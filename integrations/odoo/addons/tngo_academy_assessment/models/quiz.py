"""Proposed native contract. Not installed by the website; pinned test UUID only."""
from contextlib import contextmanager
import hashlib
import json
import secrets
from odoo import api, fields, models
from odoo.exceptions import AccessError, UserError
from ..assessment import grade, submit_attempt, validate_definition

TEST_UUID = '6321c716-9d7d-4ff7-beaa-c5753b20bdae'


class Question(models.Model):
    _inherit = 'slide.question'
    tngo_kind = fields.Selection([(v, v) for v in ('single', 'multiple', 'true_false', 'tap_image', 'ordering', 'checkpoint')], default='single', required=True)
    tngo_points = fields.Integer(default=1, required=True)
    tngo_config = fields.Json(default=dict, groups='website_slides.group_website_slides_officer')

    def _tngo_item(self):
        self.ensure_one()
        config = self.tngo_config or {}
        answers = self.answer_ids.sorted(lambda r: (r.sequence, r.id))
        item = {'id': self.id, 'title': self.question, 'kind': self.tngo_kind, 'points': self.tngo_points,
                'answers': [{'id': a.id, 'title': a.text_value} for a in answers],
                'correct': answers.ids if self.tngo_kind == 'ordering' else answers.filtered('is_correct').ids}
        if self.tngo_kind == 'tap_image':
            # Image stays native; the website proxies this authenticated binary.
            item.update(image=config.get('imageSlideId'), region=config.get('region'))
        if self.tngo_kind == 'checkpoint':
            item.update(videoSlideId=config.get('videoSlideId'), timestampMs=config.get('timestampMs'))
        return item

    @api.depends('answer_ids', 'answer_ids.is_correct', 'tngo_kind', 'tngo_points', 'tngo_config')
    def _compute_answers_validation_error(self):
        extended = self.filtered(lambda q: q.tngo_kind in ('multiple', 'ordering', 'tap_image'))
        super(Question, self - extended)._compute_answers_validation_error()
        for question in extended:
            try:
                validate_definition({'policy': {'passMark': 100, 'maxAttempts': 0}, 'questions': [question._tngo_item()]})
            except (ValueError, KeyError, TypeError):
                question.answers_validation_error = 'Invalid assessment answers.'
            else:
                question.answers_validation_error = ''


class SlidePartner(models.Model):
    _inherit = 'slide.slide.partner'
    tngo_quiz_receipts = fields.Json(default=dict, copy=False, groups='base.group_system')


class Slide(models.Model):
    _inherit = 'slide.slide'
    tngo_assessment_epoch = fields.Integer(default=0, copy=False, groups='base.group_system')
    tngo_pass_mark = fields.Float(default=100)
    tngo_max_attempts = fields.Integer(default=0)

    def _tngo_guard(self, partner_id=None, instructor=False):
        self.ensure_one()
        # Service credentials and native learner/instructor identity are both required.
        if not self.env.user.has_group('base.group_system') or self.env['ir.config_parameter'].sudo().get_param('database.uuid') != TEST_UUID:
            raise AccessError('ACADEMY_TEST_CONTRACT_REQUIRED')
        self.check_access('read')
        if self.is_category or self.slide_category != 'quiz':
            raise UserError('QUIZ_INVALID')
        if instructor:
            return
        if not self.is_published or not self.channel_id.is_published:
            raise AccessError('QUIZ_UNPUBLISHED')
        if partner_id:
            member = self.env['slide.channel.partner'].search([('channel_id', '=', self.channel_id.id), ('partner_id', '=', partner_id), ('member_status', 'in', ['joined', 'ongoing', 'completed'])], limit=1)
            if not member:
                raise AccessError('QUIZ_MEMBERSHIP_REQUIRED')
        elif not self.is_preview:
            raise AccessError('QUIZ_PREVIEW_REQUIRED')

    def _tngo_definition(self):
        questions = [q._tngo_item() for q in self.question_ids.sorted(lambda r: (r.sequence, r.id))]
        # Revisions contain only record versions, never hashes of private correct answers.
        versions = [str(self.write_date)] + [str(q.write_date) for q in self.question_ids] + [str(a.write_date) for a in self.question_ids.answer_ids]
        revision = hashlib.sha256(json.dumps(versions).encode()).hexdigest()
        return {'version': 1, 'revision': revision, 'policy': {'passMark': self.tngo_pass_mark, 'maxAttempts': self.tngo_max_attempts}, 'questions': questions}

    def tngo_quiz_read(self, partner_id=None, instructor=False):
        self._tngo_guard(partner_id, instructor)
        definition = self._tngo_definition()
        if not instructor:
            for q in definition['questions']:
                q.pop('correct', None)
                q.pop('region', None)
                if q['kind'] == 'ordering':
                    # Do not expose the native answer sequence (the correct ordering).
                    q['answers'].sort(key=lambda a: hashlib.sha256(f'{self.id}:{a["id"]}'.encode()).hexdigest())
        return definition

    def tngo_quiz_submit(self, partner_id, answers, revision, request_key):
        self._tngo_guard(partner_id)
        if type(partner_id) is not int or partner_id <= 0:
            raise AccessError('QUIZ_MEMBERSHIP_REQUIRED')
        try:
            return submit_attempt(NativeStore(self, partner_id), answers, revision, request_key)
        except ValueError as exc:
            raise UserError(str(exc)) from None

    def tngo_quiz_preview(self, answers, revision):
        self._tngo_guard()
        definition = self._tngo_definition()
        if definition['revision'] != revision:
            raise UserError('QUIZ_REVISION_CHANGED')
        try:
            return dict(grade(definition, answers), attempts=0, completed=False, pointsAwarded=0, canRetry=True)
        except ValueError as exc:
            raise UserError(str(exc)) from None

    def tngo_quiz_save(self, instructor_email, definition):
        self._tngo_guard(instructor=True)
        if self.channel_id.user_id.partner_id.email_normalized != str(instructor_email).strip().lower():
            raise AccessError('QUIZ_INSTRUCTOR_REQUIRED')
        with self.env.cr.savepoint():
            self.env.cr.execute('SELECT id FROM slide_slide WHERE id=%s FOR UPDATE', [self.id])
            self.invalidate_recordset()
            if definition.get('revision') != self._tngo_definition()['revision']:
                raise UserError('QUIZ_REVISION_CHANGED')
            try:
                validate_definition(definition)
            except (ValueError, KeyError, TypeError) as exc:
                raise UserError('QUIZ_DEFINITION_INVALID') from exc
            # All questions saved atomically, preserving native IDs when editing.
            if any(type(q.get('id')) is not int or not isinstance(q.get('title'), str) or not 1 <= len(q['title'].strip()) <= 2000 or any(type(a.get('id')) is not int or not isinstance(a.get('title'), str) or not 1 <= len(a['title'].strip()) <= 2000 for a in q['answers']) for q in definition['questions']):
                raise UserError('QUIZ_DEFINITION_INVALID')
            existing = self.question_ids
            retained = []
            for index, q in enumerate(definition['questions']):
                current = existing.filtered(lambda row: row.id == q['id'])
                if q['id'] > 0 and not current:
                    raise UserError('QUIZ_QUESTION_CHANGED')
                config = {}
                if q['kind'] in ('checkpoint', 'tap_image'):
                    media_id = q.get('videoSlideId') if q['kind'] == 'checkpoint' else q.get('image')
                    media = self.env['slide.slide'].browse(media_id).exists()
                    if not media or media.channel_id != self.channel_id or media.slide_category != ('video' if q['kind'] == 'checkpoint' else 'infographic'):
                        raise UserError('QUIZ_MEDIA_INVALID')
                    if self.is_preview and not media.is_preview:
                        raise UserError('QUIZ_MEDIA_PREVIEW_REQUIRED')
                    if q['kind'] == 'checkpoint':
                        if q['timestampMs'] > media.completion_time * 3600000:
                            raise UserError('QUIZ_CHECKPOINT_INVALID')
                        config = {'videoSlideId': media.id, 'timestampMs': q['timestampMs']}
                    else:
                        config = {'imageSlideId': media.id, 'region': q['region']}
                ordered = sorted(q['answers'], key=lambda a: q['correct'].index(a['id'])) if q['kind'] == 'ordering' else q['answers']
                answer_values = [{'text_value': a['title'], 'is_correct': a['id'] in q['correct'], 'sequence': i} for i, a in enumerate(ordered)]
                # Record IDs must not reveal the correct ordering via creation order.
                if q['kind'] == 'ordering':
                    secrets.SystemRandom().shuffle(answer_values)
                vals = {'question': q['title'], 'sequence': index, 'tngo_kind': q['kind'], 'tngo_points': q['points'], 'tngo_config': config,
                        'answer_ids': [(5, 0, 0)] + [(0, 0, values) for values in answer_values]}
                if current:
                    current.write(vals)
                else:
                    current = self.env['slide.question'].create(dict(vals, slide_id=self.id))
                retained.append(current.id)
            (existing - self.env['slide.question'].browse(retained)).unlink()
            self.write({'tngo_pass_mark': definition['policy']['passMark'], 'tngo_max_attempts': definition['policy']['maxAttempts']})
        return self.tngo_quiz_read(instructor=True)


class NativeStore:
    def __init__(self, slide, partner_id):
        self.slide, self.partner_id = slide, partner_id
        self.row = None

    @contextmanager
    def transaction(self):
        with self.slide.env.cr.savepoint():
            # Transaction-scoped native lock. No Worker-local lock, TTL or D1 grade copy.
            self.slide.env.cr.execute('SELECT id FROM slide_slide WHERE id=%s FOR UPDATE', [self.slide.id])
            # Force an MVCC row version too: Odoo uses REPEATABLE READ. A waiting
            # transaction with an older snapshot must serialize/retry, not read stale progress.
            self.slide.env.cr.execute('UPDATE slide_slide SET tngo_assessment_epoch=COALESCE(tngo_assessment_epoch,0)+1 WHERE id=%s', [self.slide.id])
            self.slide.invalidate_recordset()
            self.slide.question_ids.invalidate_recordset()
            self.slide.question_ids.answer_ids.invalidate_recordset()
            self.slide._tngo_guard(self.partner_id)
            model = self.slide.env['slide.slide.partner']
            self.row = model.search([('slide_id', '=', self.slide.id), ('partner_id', '=', self.partner_id)], limit=1)
            if self.row:
                self.slide.env.cr.execute('SELECT id FROM slide_slide_partner WHERE id=%s FOR UPDATE', [self.row.id])
                self.row.invalidate_recordset()
            else:
                self.row = model.create({'slide_id': self.slide.id, 'partner_id': self.partner_id, 'channel_id': self.slide.channel_id.id})
            yield

    def receipt(self, key):
        return (self.row.tngo_quiz_receipts or {}).get(key)

    def definition(self):
        return self.slide._tngo_definition()

    def progress(self):
        return {'completed': self.row.completed, 'attempts': self.row.quiz_attempts_count}

    def award(self, attempts):
        users = self.slide.env['res.users'].search([('partner_id', '=', self.partner_id), ('active', '=', True)])
        if len(users) != 1:
            raise UserError('QUIZ_NATIVE_LEARNER_IDENTITY_REQUIRED')
        gains = [self.slide.quiz_first_attempt_reward, self.slide.quiz_second_attempt_reward, self.slide.quiz_third_attempt_reward, self.slide.quiz_fourth_attempt_reward]
        reward = gains[min(attempts, 4)-1]
        if reward:
            users._add_karma(reward, self.slide, 'Quiz Completed')
        return reward

    def save_progress(self, completed, attempts):
        # Failed retakes never send completed=False to native progress.
        vals = {'quiz_attempts_count': attempts}
        if completed:
            vals['completed'] = True
        self.row.write(vals)

    def save_receipt(self, key, digest, result):
        receipts = dict(self.row.tngo_quiz_receipts or {})
        # Never prune idempotency keys: deleting one could double-count an old retry.
        receipts[key] = {'digest': digest, 'result': result}
        self.row.write({'tngo_quiz_receipts': receipts})
