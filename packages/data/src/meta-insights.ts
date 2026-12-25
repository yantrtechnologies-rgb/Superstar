/**
 * Views and reach need Meta's insights permissions (read_insights, instagram_manage_insights and
 * instagram_business_manage_insights). Until Meta approves them for this app, asking for them would break connecting for
 * everyone without a role on the app, so they are requested and read only when the operator turns this on.
 */
export function metaInsightsEnabled() { return process.env.META_INSIGHTS_ENABLED === 'true'; }
