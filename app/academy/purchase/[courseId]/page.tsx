import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-source";
import { requireCustomerUser } from "../../../customer-auth";
import { CourseCard } from "../../_ui/course-card";
import { EmbeddedPayment } from "./payment";

export default async function PurchasePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireCustomerUser(`/academy/purchase/${encodeURIComponent(courseId)}`);
  const course = await getPublishedAcademyCourse(courseId, "id");
  if (!course || course.accessModel !== "paid") notFound();
  return (
    <main className="taPage acLight" data-academy="checkout">
      <h1>Checkout</h1>
      <div className="acCheckout">
        <section className="acCheckoutPanel">
          <h2>Order summary</h2>
          <CourseCard course={course} />
        </section>
        <EmbeddedPayment courseId={courseId} />
      </div>
    </main>
  );
}
