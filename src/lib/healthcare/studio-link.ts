/**
 * Healthcare Reporting Studio: a separate application with its own sign-in and its own access rules.
 * The dashboard only opens it in a new window; no data and no session is passed in either direction.
 */
export const REPORTING_STUDIO_URL = 'https://sp-reporting-healthcare.lovable.app';
export const REPORTING_STUDIO_NOTE = 'Opens the Reporting Studio in a new window. It is a separate application with its own sign-in.';
export function openReportingStudio(): void { window.open(REPORTING_STUDIO_URL, '_blank', 'noopener,noreferrer'); }
