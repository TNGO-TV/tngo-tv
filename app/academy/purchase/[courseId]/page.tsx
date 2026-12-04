import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-source";
import { requireCustomerUser } from "../../../customer-auth";
import { CheckoutFrame } from "./checkout-frame";

export default async function PurchasePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireCustomerUser(`/academy/purchase/${encodeURIComponent(courseId)}`);
  const course = await getPublishedAcademyCourse(courseId, "id");
  if (!course || course.accessModel !== "paid") notFound();
  return <CheckoutFrame key={course.id} course={course} />;
}
