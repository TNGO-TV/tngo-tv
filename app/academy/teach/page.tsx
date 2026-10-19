import type { Metadata } from "next";
import { AcademyFooter } from "../academy-components";
import { TeachSignUpForm } from "./teach-sign-up-form";
import "../academy-v2.css";

export const metadata: Metadata = { title: "Teach on TNGO | TNGO Academy" };

export default function TeachOnTngoPage() {
  return (
    <main className="academyPage acTeach">
      <div className="acWrap acTeachGrid">
        <div className="acTeachIntro">
          <h1 className="acHeading">Teach on TNGO</h1>
          <div className="acHero acMedia" role="presentation" />
        </div>
        <TeachSignUpForm />
      </div>
      <AcademyFooter />
    </main>
  );
}
