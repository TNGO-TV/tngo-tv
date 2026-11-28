import { FeedbackList } from "./feedback-list";
import "../../invite/invite.css";
export const metadata = { title: "Feedback | TNGO Studio" };
export default function FeedbackPage() {
  return (
    <main className="invitationPage">
      <h1>Feedback</h1>
      <FeedbackList />
    </main>
  );
}
