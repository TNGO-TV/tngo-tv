/**
 * @param {{ email?: string, userId?: string, orderIds?: string[], pageText?: string, billingMode?: string | null, billingStatus?: number, crossOrderStatuses?: Array<{ status: number }> }} left
 * @param {{ email?: string, userId?: string, orderIds?: string[], pageText?: string, billingMode?: string | null, billingStatus?: number, crossOrderStatuses?: Array<{ status: number }> }} right
 */
export function isolationProblems(left, right) {
  const problems = [];
  if (!left.email || !right.email) problems.push("one account email was not visible");
  if (left.email && right.email && left.email.toLowerCase() === right.email.toLowerCase()) {
    problems.push("both sessions show the same email");
  }
  if (left.userId && right.userId && left.userId === right.userId) problems.push("both sessions share a user id");
  if (left.billingStatus !== 200) problems.push("account A billing was not readable by account A");
  if (right.billingStatus !== 200) problems.push("account B billing was not readable by account B");
  if (left.billingMode !== "test") problems.push("account A billing is not test mode");
  if (right.billingMode !== "test") problems.push("account B billing is not test mode");
  const rightOrders = new Set(right.orderIds ?? []);
  for (const orderId of left.orderIds ?? []) {
    if (rightOrders.has(orderId)) problems.push("both accounts list the same order");
  }
  if (left.email && (right.pageText ?? "").toLowerCase().includes(left.email.toLowerCase())) {
    problems.push("account B page shows account A email");
  }
  if (right.email && (left.pageText ?? "").toLowerCase().includes(right.email.toLowerCase())) {
    problems.push("account A page shows account B email");
  }
  for (const cross of right.crossOrderStatuses ?? []) {
    if (cross.status === 200) problems.push("account B read an order that belongs to account A");
  }
  for (const cross of left.crossOrderStatuses ?? []) {
    if (cross.status === 200) problems.push("account A read an order that belongs to account B");
  }
  return problems;
}
