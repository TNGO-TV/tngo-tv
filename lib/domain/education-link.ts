export function learnerCoursePath(slug: string) {
  return `/academy/courses/${encodeURIComponent(slug)}`;
}

export function channelOwnerCoursePath() {
  return "/course-studio";
}
