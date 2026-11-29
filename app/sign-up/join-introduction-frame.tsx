import type { ReactNode } from "react";

// The registration (439:561/587/612) and verification (439:785/812/838)
// proposals place the introduction and the existing interactive form in one screen.
export function JoinIntroductionFrame({
  title,
  description,
  continueTo,
  children,
}: {
  title: string;
  description: string;
  continueTo?: string;
  children: ReactNode;
}) {
  return (
    <div className="joinScreen">
      <header className="joinIntro">
        <h1>{title}</h1>
        <p>{description}</p>
        {continueTo && (
          <a className="invitationButton" href={continueTo}>
            Continue
          </a>
        )}
      </header>
      {children}
    </div>
  );
}
