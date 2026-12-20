/** TNGO owner, an Academy channel and a verified instructor channel on a migrated database. */
export function seedAcademyInstructor(db, { legacyAcademyChannel = false } = {}) {
  const owner = "owner@tngo.test";
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO', 'platform');
    INSERT INTO organization_memberships (id, organization_id, user_email, role, status, account_user_id)
    VALUES ('stripe_owner_membership', 'org_tngo', '${owner}', 'owner', 'active', 'clerk:academy-owner');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('stripe_academy_channel', 'org_tngo', '${legacyAcademyChannel ? "academy" : "firearms-101"}', '${legacyAcademyChannel ? "Academy" : "Firearms 101"}',
       'platform', 'verified', 'active'),
      ('stripe_instructor_channel', 'org_tngo', 'stripe-instructor', 'Stripe Instructor',
       'instructor', 'verified', 'active');
    INSERT INTO channel_studio_workspaces
      (channel_id, organization_id, status, template_key, template_version,
       terms_version, created_by, updated_by)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'active', 'standard_channel_v1', 1,
       'channel_media_terms_v1', '${owner}', '${owner}');
    INSERT INTO academy_instructor_profiles
      (channel_id, organization_id, display_name, created_by, updated_by, actor_account_user_id)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'Stripe Instructor', '${owner}', '${owner}', 'clerk:academy-owner');
    UPDATE academy_instructor_profiles
    SET verification_status = 'verified', verification_evidence_json = '{}',
        verification_evidence_sha256 = '${"1".repeat(64)}', verified_by = '${owner}',
        verified_at = CURRENT_TIMESTAMP, status = 'active', updated_by = '${owner}', version = 2
    WHERE channel_id = 'stripe_instructor_channel';
  `);
}

/** The pre-0228 Academy course stack, for rehearsing the historical upgrade path only. */
export function seedPublishedPaidCourseWithCommerce(db, { legacyAcademyChannel = false } = {}) {
  const owner = "owner@tngo.test";
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO', 'platform');
    INSERT INTO organization_memberships (id, organization_id, user_email, role, status)
    VALUES ('stripe_owner_membership', 'org_tngo', '${owner}', 'owner', 'active');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('stripe_academy_channel', 'org_tngo', '${legacyAcademyChannel ? "academy" : "firearms-101"}', '${legacyAcademyChannel ? "Academy" : "Firearms 101"}',
       'platform', 'verified', 'active'),
      ('stripe_instructor_channel', 'org_tngo', 'stripe-instructor', 'Stripe Instructor',
       'instructor', 'verified', 'active');
    INSERT INTO channel_studio_workspaces
      (channel_id, organization_id, status, template_key, template_version,
       terms_version, created_by, updated_by)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'active', 'standard_channel_v1', 1,
       'channel_media_terms_v1', '${owner}', '${owner}');
    INSERT INTO academy_instructor_profiles
      (channel_id, organization_id, display_name, created_by, updated_by)
    VALUES
      ('stripe_instructor_channel', 'org_tngo', 'Stripe Instructor', '${owner}', '${owner}');
    UPDATE academy_instructor_profiles
    SET verification_status = 'verified', verification_evidence_json = '{}',
        verification_evidence_sha256 = '${"1".repeat(64)}', verified_by = '${owner}',
        verified_at = CURRENT_TIMESTAMP, status = 'active', updated_by = '${owner}', version = 2
    WHERE channel_id = 'stripe_instructor_channel';
    INSERT INTO programmes
      (id, organization_id, channel_id, slug, title, classification, rights_confirmed, created_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe_academy_channel', 'stripe-paid-course',
       'Stripe Paid Course', 'education', 1, '${owner}');
    INSERT INTO academy_courses
      (programme_id, organization_id, academy_channel_id, instructor_channel_id,
       access_model, price_minor, currency, create_idempotency_key,
       create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe_academy_channel',
       'stripe_instructor_channel', 'paid', 2500, 'USD', 'stripe-course-create',
       '${"2".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO academy_modules
      (id, organization_id, course_id, slug, title, sort_order,
       create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_module', 'org_tngo', 'stripe_paid_course', 'module-one', 'Module one', 0,
       'stripe-module-create', '${"3".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO episodes
      (id, organization_id, programme_id, slug, title, status, created_by)
    VALUES
      ('stripe_lesson', 'org_tngo', 'stripe_paid_course', 'lesson-one', 'Lesson one',
       'draft', '${owner}');
    INSERT INTO academy_lessons
      (episode_id, organization_id, course_id, module_id, lesson_type, status,
       sort_order, create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('stripe_lesson', 'org_tngo', 'stripe_paid_course', 'stripe_module', 'article',
       'draft', 0, 'stripe-lesson-create', '${"4".repeat(64)}', '${owner}', '${owner}');
    UPDATE academy_lessons
    SET article_body = 'Reviewed paid lesson', status = 'ready', updated_by = '${owner}', version = 2
    WHERE episode_id = 'stripe_lesson';
    UPDATE academy_courses
    SET status = 'pending_review', review_snapshot_json = '{}',
        review_snapshot_sha256 = '${"5".repeat(64)}', submitted_by = '${owner}',
        submitted_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 2
    WHERE programme_id = 'stripe_paid_course';
    UPDATE academy_courses
    SET status = 'approved', review_evidence_json = '{}',
        review_evidence_sha256 = '${"6".repeat(64)}', reviewed_by = '${owner}',
        reviewed_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 3
    WHERE programme_id = 'stripe_paid_course';
    INSERT INTO content_revisions
      (id, organization_id, subject_type, subject_id, revision_number,
       snapshot_json, snapshot_sha256, status, created_by, submitted_at)
    VALUES
      ('stripe_lesson_revision', 'org_tngo', 'episode', 'stripe_lesson', 1,
       '{}', '${"7".repeat(64)}', 'approved', '${owner}', CURRENT_TIMESTAMP);
    UPDATE episodes
    SET status = 'published', published_revision_id = 'stripe_lesson_revision', version = 2
    WHERE id = 'stripe_lesson';
    UPDATE academy_lessons
    SET status = 'published', updated_by = '${owner}', version = 3
    WHERE episode_id = 'stripe_lesson';
    UPDATE academy_modules
    SET status = 'published', updated_by = '${owner}', version = 2
    WHERE id = 'stripe_module';
    INSERT INTO academy_course_commerce
      (course_id, organization_id, provider, mode, price_minor, currency, status,
       automatic_activation, activated_by, activated_at, created_by, updated_by)
    VALUES
      ('stripe_paid_course', 'org_tngo', 'stripe', 'test', 2500, 'USD', 'active',
       0, '${owner}', CURRENT_TIMESTAMP, '${owner}', '${owner}');
    UPDATE academy_courses
    SET status = 'published', publish_evidence_sha256 = '${"8".repeat(64)}',
        published_by = '${owner}', published_at = CURRENT_TIMESTAMP,
        updated_by = '${owner}', version = 4
    WHERE programme_id = 'stripe_paid_course';
    UPDATE programmes
    SET status = 'published', version = 2, updated_at = CURRENT_TIMESTAMP
    WHERE id = 'stripe_paid_course';
  `);
}
