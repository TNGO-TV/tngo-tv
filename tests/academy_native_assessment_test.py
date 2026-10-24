"""Runs the actual assessment coordinator against concurrent SQLite transactions.

This proves coordinator ordering/rollback, not Odoo/Postgres installation or MVCC
acceptance. Native adapter SQL/fence and provider acceptance are tracked separately.
"""
import copy
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import unittest

SOURCE = Path(__file__).resolve().parents[1] / 'integrations/odoo/addons/tngo_academy_assessment/assessment.py'
spec = importlib.util.spec_from_file_location('academy_assessment', SOURCE)
assessment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(assessment)
KEY = '11111111-1111-4111-8111-111111111111'
KEY2 = '22222222-2222-4222-8222-222222222222'
REVISION = 'a'*64
DEFINITION = {'revision': REVISION, 'policy': {'passMark': 75, 'maxAttempts': 0}, 'questions': [
    {'id': 1, 'kind': 'single', 'points': 1, 'answers': [{'id': 11}, {'id': 12}], 'correct': [11]}]}
PASS = [{'questionId': 1, 'answerIds': [11]}]
FAIL = [{'questionId': 1, 'answerIds': [12]}]


class Store:
    def __init__(self, path, definition=None, entered=None, release=None, attempting=None, break_receipt=False):
        self.path, self.d = path, definition or copy.deepcopy(DEFINITION)
        self.entered, self.release, self.attempting = entered, release, attempting
        self.break_receipt = break_receipt

    @contextmanager
    def transaction(self):
        self.db = sqlite3.connect(self.path, timeout=5)
        try:
            if self.attempting:
                self.attempting.set()
            self.db.execute('BEGIN IMMEDIATE')
            if self.entered:
                self.entered.set()
            if self.release:
                assert self.release.wait(5)
            yield
            self.db.commit()
        except BaseException:
            self.db.rollback()
            raise
        finally:
            self.db.close()

    def receipt(self, key):
        row = self.db.execute('SELECT digest,result FROM receipts WHERE key=?', (key,)).fetchone()
        return {'digest': row[0], 'result': json.loads(row[1])} if row else None

    def definition(self):
        return self.d

    def progress(self):
        row = self.db.execute('SELECT completed,attempts FROM progress').fetchone()
        return {'completed': bool(row[0]), 'attempts': row[1]}

    def award(self, attempts):
        points = [10, 7, 5, 2][min(attempts, 4)-1]
        self.db.execute('UPDATE progress SET karma=karma+?', (points,))
        return points

    def save_progress(self, completed, attempts):
        self.db.execute('UPDATE progress SET completed=?,attempts=?', (completed, attempts))

    def save_receipt(self, key, digest, result):
        if self.break_receipt:
            raise RuntimeError('forced receipt failure')
        self.db.execute('INSERT INTO receipts VALUES(?,?,?)', (key, digest, json.dumps(result)))


class NativeAssessment(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name)/'native.db'
        with sqlite3.connect(self.path) as db:
            db.executescript('CREATE TABLE progress(completed INTEGER, attempts INTEGER, karma INTEGER); INSERT INTO progress VALUES(0,0,0); CREATE TABLE receipts(key TEXT PRIMARY KEY,digest TEXT,result TEXT);')

    def tearDown(self):
        self.tmp.cleanup()

    def state(self):
        with sqlite3.connect(self.path) as db:
            return db.execute('SELECT completed,attempts,karma FROM progress').fetchone()

    def race(self, first_answer, second_answer, second_key=KEY2, definition=None):
        locked, release, trying = threading.Event(), threading.Event(), threading.Event()
        first = Store(self.path, definition, entered=locked, release=release)
        second = Store(self.path, definition, attempting=trying)
        with ThreadPoolExecutor(max_workers=2) as pool:
            a = pool.submit(assessment.submit_attempt, first, first_answer, REVISION, KEY)
            self.assertTrue(locked.wait(5))
            b = pool.submit(assessment.submit_attempt, second, second_answer, REVISION, second_key)
            self.assertTrue(trying.wait(5))
            self.assertFalse(b.done(), 'second operation must wait for native transaction')
            release.set()
            return a.result(), b.result()

    def test_forced_pass_then_fail_cannot_reverse_completion_or_lose_attempt(self):
        passed, failed = self.race(PASS, FAIL)
        self.assertTrue(passed['passed'])
        self.assertFalse(failed['passed'])
        self.assertTrue(failed['completed'])
        self.assertEqual(self.state(), (1, 2, 10))

    def test_forced_fail_then_pass_counts_both_and_awards_second_attempt_points(self):
        _, passed = self.race(FAIL, PASS)
        self.assertEqual(passed['pointsAwarded'], 7)
        self.assertEqual(self.state(), (1, 2, 7))

    def test_concurrent_same_key_is_one_attempt_and_one_karma_award(self):
        a, b = self.race(PASS, PASS, KEY)
        self.assertEqual(a, b)
        self.assertEqual(self.state(), (1, 1, 10))
        # Lost-response retry returns the same receipt even after policy changes.
        changed = copy.deepcopy(DEFINITION);changed['revision'] = 'b'*64
        self.assertEqual(assessment.submit_attempt(Store(self.path, changed), PASS, REVISION, KEY), a)

    def test_key_reuse_with_changed_answers_is_conflict_not_second_attempt(self):
        assessment.submit_attempt(Store(self.path), PASS, REVISION, KEY)
        with self.assertRaisesRegex(ValueError, 'KEY_CONFLICT'):
            assessment.submit_attempt(Store(self.path), FAIL, REVISION, KEY)
        self.assertEqual(self.state(), (1, 1, 10))

    def test_receipt_failure_rolls_back_progress_and_karma(self):
        with self.assertRaisesRegex(RuntimeError, 'receipt failure'):
            assessment.submit_attempt(Store(self.path, break_receipt=True), PASS, REVISION, KEY)
        self.assertEqual(self.state(), (0, 0, 0))
        assessment.submit_attempt(Store(self.path), PASS, REVISION, KEY)
        self.assertEqual(self.state(), (1, 1, 10))

    def test_attempt_limit_is_checked_under_lock(self):
        d = copy.deepcopy(DEFINITION);d['policy']['maxAttempts'] = 1
        with self.assertRaisesRegex(ValueError, 'ATTEMPTS_EXHAUSTED'):
            self.race(FAIL, PASS, definition=d)
        self.assertEqual(self.state(), (0, 1, 0))

    def test_stale_revision_and_malformed_answers_do_not_consume_attempts(self):
        for answers, revision in [(PASS, 'b'*64), ([{'questionId': 1, 'answerIds': [999]}], REVISION), ([{'questionId': 1, 'answerIds': [11,11]}], REVISION)]:
            with self.assertRaises(ValueError):
                assessment.submit_attempt(Store(self.path), answers, revision, KEY)
        self.assertEqual(self.state(), (0, 0, 0))

    def test_all_question_types_and_weighted_policy(self):
        questions=[];answers=[]
        for index, kind in enumerate(['single','multiple','true_false','ordering','checkpoint','tap_image'],1):
            q={'id':index,'kind':kind,'points':2,'answers':[{'id':11},{'id':12}],'correct':[11]}
            a={'questionId':index,'answerIds':[11]}
            if kind=='multiple':q['correct']=[11,12];a['answerIds']=[12,11]
            if kind=='ordering':q['correct']=[12,11];a['answerIds']=[12,11]
            if kind=='checkpoint':q.update(videoSlideId=9,timestampMs=5000)
            if kind=='tap_image':q.update(image=8,region={'x':.25,'y':.25,'width':.5,'height':.5});a={'questionId':index,'point':{'x':.5,'y':.5}}
            questions.append(q);answers.append(a)
        d={'policy':{'passMark':80,'maxAttempts':2},'questions':questions}
        self.assertEqual(assessment.grade(d,answers)['points'],12)
        answers[3]['answerIds']=[11,12]
        result=assessment.grade(d,answers)
        self.assertEqual(result['points'],10);self.assertTrue(result['passed'])
        answers[1]['answerIds']=[11]
        self.assertFalse(assessment.grade(d,answers)['passed'])
        answers[-1]['point']['x']=float('nan')
        with self.assertRaises(ValueError):assessment.grade(d,answers)

    def test_failed_retakes_remain_monotonic_across_many_threads(self):
        assessment.submit_attempt(Store(self.path), PASS, REVISION, KEY)
        with ThreadPoolExecutor(max_workers=8) as pool:
            results=list(pool.map(lambda n:assessment.submit_attempt(Store(self.path), FAIL, REVISION, f'{n:08x}-1111-4111-8111-111111111111'),range(30,46)))
        self.assertTrue(all(r['completed'] for r in results))
        self.assertEqual(self.state(),(1,17,10))


if __name__=='__main__':unittest.main()
