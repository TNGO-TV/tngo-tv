/**
 * Shared SQL predicate for every full-course learner access path.
 * The surrounding query must expose `course` and `enrollment` aliases.
 */
export const academyEnrollmentAccessPredicate = `
  (
    (course.access_model = 'free'
      AND course.price_minor = 0
      AND enrollment.entitlement_id IS NULL)
    OR (course.access_model = 'paid' AND course.paywall_enabled = 0)
    OR (
      course.access_model = 'paid'
      AND course.price_minor > 0
      AND course.currency = 'USD'
      AND EXISTS (
        SELECT 1
        FROM academy_entitlements entitlement
        JOIN academy_checkout_orders orders
          ON ('academy_checkout:' || orders.id) = entitlement.source_reference
         AND orders.organization_id = entitlement.organization_id
        WHERE entitlement.id = enrollment.entitlement_id
          AND entitlement.organization_id = enrollment.organization_id
          AND entitlement.course_id = enrollment.course_id
          AND entitlement.account_user_id = enrollment.account_user_id
          AND entitlement.user_email = enrollment.user_email
          AND entitlement.grant_type = 'purchase'
          AND entitlement.granted_by = 'stripe:test'
          AND entitlement.status = 'active'
          AND datetime(entitlement.starts_at) <= CURRENT_TIMESTAMP
          AND (entitlement.expires_at IS NULL OR datetime(entitlement.expires_at) > CURRENT_TIMESTAMP)
          AND orders.course_id = entitlement.course_id
          AND orders.account_user_id = entitlement.account_user_id
          AND orders.user_email = entitlement.user_email
          AND orders.status = 'paid'
          AND orders.provider = 'stripe'
          AND orders.mode = 'test'
      )
    )
  )
`;
