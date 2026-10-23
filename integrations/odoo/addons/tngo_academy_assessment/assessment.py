"""Pure assessment rules; the store transaction is owned by Odoo, never TNGO D1."""
import hashlib
import json
import math
import re

KINDS = ('single', 'multiple', 'true_false', 'tap_image', 'ordering', 'checkpoint')


def validate_definition(definition):
    policy = definition['policy']
    if type(policy['passMark']) not in (int, float) or not 0 < policy['passMark'] <= 100:
        raise ValueError('QUIZ_POLICY_INVALID')
    if type(policy['maxAttempts']) is not int or not 0 <= policy['maxAttempts'] <= 1000:
        raise ValueError('QUIZ_POLICY_INVALID')
    questions = definition['questions']
    if not 1 <= len(questions) <= 100 or len({q['id'] for q in questions}) != len(questions):
        raise ValueError('QUIZ_QUESTIONS_INVALID')
    for q in questions:
        if q['kind'] not in KINDS or type(q['points']) is not int or not 1 <= q['points'] <= 1000:
            raise ValueError('QUIZ_QUESTION_INVALID')
        ids = [a['id'] for a in q['answers']]
        if len(ids) != len(set(ids)):
            raise ValueError('QUIZ_ANSWER_INVALID')
        correct = q.get('correct', [])
        if q['kind'] == 'tap_image':
            region = q.get('region', {})
            if not q.get('image') or set(region) != {'x', 'y', 'width', 'height'} or any(type(v) not in (int, float) or not math.isfinite(v) for v in region.values()):
                raise ValueError('QUIZ_REGION_INVALID')
            if not (0 <= region['x'] < 1 and 0 <= region['y'] < 1 and 0 < region['width'] <= 1-region['x'] and 0 < region['height'] <= 1-region['y']):
                raise ValueError('QUIZ_REGION_INVALID')
        else:
            if not 2 <= len(ids) <= 20 or not correct or len(set(correct)) != len(correct) or any(i not in ids for i in correct):
                raise ValueError('QUIZ_ANSWER_INVALID')
            if q['kind'] in ('single', 'true_false', 'checkpoint') and len(correct) != 1:
                raise ValueError('QUIZ_ANSWER_INVALID')
            if q['kind'] == 'true_false' and len(ids) != 2:
                raise ValueError('QUIZ_ANSWER_INVALID')
            if q['kind'] == 'ordering' and set(correct) != set(ids):
                raise ValueError('QUIZ_ORDER_INVALID')
        if q['kind'] == 'checkpoint' and (type(q.get('videoSlideId')) is not int or q['videoSlideId'] <= 0 or type(q.get('timestampMs')) is not int or q['timestampMs'] < 0):
            raise ValueError('QUIZ_CHECKPOINT_INVALID')


def grade(definition, answers):
    validate_definition(definition)
    questions = definition['questions']
    if not isinstance(answers, list) or len(answers) != len(questions) or any(not isinstance(a, dict) or type(a.get('questionId')) is not int for a in answers):
        raise ValueError('QUIZ_ANSWERS_INVALID')
    by_id = {a['questionId']: a for a in answers}
    if len(by_id) != len(questions) or set(by_id) != {q['id'] for q in questions}:
        raise ValueError('QUIZ_ANSWERS_INVALID')
    earned = 0
    for q in questions:
        a = by_id[q['id']]
        if q['kind'] == 'tap_image':
            if set(a) != {'questionId', 'point'} or not isinstance(a['point'], dict) or set(a['point']) != {'x', 'y'} or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in a['point'].values()):
                raise ValueError('QUIZ_POINT_INVALID')
            point, region = a['point'], q['region']
            passed = region['x'] <= point['x'] <= region['x']+region['width'] and region['y'] <= point['y'] <= region['y']+region['height']
        else:
            ids = a.get('answerIds')
            if set(a) != {'questionId', 'answerIds'} or not isinstance(ids, list) or not ids or any(type(i) is not int for i in ids) or len(set(ids)) != len(ids) or any(i not in {o['id'] for o in q['answers']} for i in ids):
                raise ValueError('QUIZ_ANSWERS_INVALID')
            if q['kind'] in ('single', 'true_false', 'checkpoint') and len(ids) != 1:
                raise ValueError('QUIZ_ANSWERS_INVALID')
            if q['kind'] == 'ordering' and len(ids) != len(q['answers']):
                raise ValueError('QUIZ_ANSWERS_INVALID')
            passed = ids == q['correct'] if q['kind'] == 'ordering' else set(ids) == set(q['correct'])
        if passed:
            earned += q['points']
    total = sum(q['points'] for q in questions)
    return {'passed': earned * 100 >= definition['policy']['passMark'] * total, 'score': round(earned/total*100, 2), 'passMark': definition['policy']['passMark'], 'points': earned, 'totalPoints': total}


def submit_attempt(store, answers, revision, key):
    """One native transaction: lock, idempotency, current policy, grade, progress, karma, receipt.

    The store must hold its native row lock until transaction COMMIT, including after
    this function returns. An unknown HTTP outcome is retried with the SAME key/body.
    """
    if not isinstance(key, str) or not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}', key):
        raise ValueError('QUIZ_KEY_INVALID')
    digest = hashlib.sha256(json.dumps({'answers': answers, 'revision': revision}, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()
    with store.transaction():
        previous = store.receipt(key)
        if previous:
            if previous['digest'] != digest:
                raise ValueError('QUIZ_KEY_CONFLICT')
            return previous['result']
        definition = store.definition()
        if revision != definition['revision']:
            raise ValueError('QUIZ_REVISION_CHANGED')
        progress = store.progress()
        maximum = definition['policy']['maxAttempts']
        if maximum and progress['attempts'] >= maximum:
            raise ValueError('QUIZ_ATTEMPTS_EXHAUSTED')
        result = grade(definition, answers)
        attempts = progress['attempts'] + 1
        completed = progress['completed'] or result['passed']
        reward = store.award(attempts) if result['passed'] and not progress['completed'] else 0
        store.save_progress(completed, attempts)
        result.update(attempts=attempts, completed=completed, pointsAwarded=reward, canRetry=not result['passed'] and (maximum == 0 or attempts < maximum))
        store.save_receipt(key, digest, result)
        return result
