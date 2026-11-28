import {
  createStudioTemplateDraft,
  listStudioTemplates,
} from "../../../lib/domain/studio-templates/index.js";
import "./templates.css";

const areas = [
  {
    audience: "creator",
    label: "Creators",
    description: "Develop an idea, a series or a teaching partnership into a brief for discussion.",
  },
  {
    audience: "brand",
    label: "Brands",
    description: "Describe a sponsorship, campaign or resource offer and the decisions it needs.",
  },
  {
    audience: "academy",
    label: "Academy",
    description:
      "Build a learning outline in Course Studio, then add your own course details and lessons.",
  },
] as const;

const fieldLabels: Record<string, string> = {
  title: "Working title",
  synopsis: "Brief",
  shortDescription: "Short description",
  description: "Description",
  outcomes: "Learning outcomes",
  audience: "Who it is for",
  prerequisites: "Before starting",
  essentials: "Essential materials",
  recommendedTools: "Optional resources",
};

export default function StudioTemplatesPage() {
  return (
    <main className="operationsWorkspace templateWorkspace">
      <header className="templateHeading">
        <p className="templateEyebrow">TNGo Operations</p>
        <h1>Templates</h1>
        <p>
          Choose a starting point for a creator proposal, brand brief or learning experience.
          Preview the guidance, then start in the workspace it belongs to.
        </p>
      </header>

      <nav className="templateJumpLinks" aria-label="Template categories">
        {areas.map((area) => (
          <a href={`#${area.audience}-templates`} key={area.audience}>
            {area.label}
          </a>
        ))}
      </nav>

      {areas.map((area) => (
        <section
          className="templateArea"
          id={`${area.audience}-templates`}
          aria-labelledby={`${area.audience}-heading`}
          key={area.audience}
        >
          <div className="templateAreaHeading">
            <h2 id={`${area.audience}-heading`}>{area.label}</h2>
            <p>{area.description}</p>
          </div>
          <div className="templateCardGrid">
            {listStudioTemplates({ audience: area.audience }).map((template) => {
              const draft = createStudioTemplateDraft(template.id);
              return (
                <article
                  className="templateCard"
                  key={template.id}
                  aria-labelledby={`${template.id}-title`}
                >
                  <h3 id={`${template.id}-title`}>{template.label}</h3>
                  <p className="templateSummary">{template.summary}</p>
                  <details className="templatePreview">
                    <summary>
                      Preview <span className="templateVisuallyHidden">{template.label} </span>
                      guidance
                    </summary>
                    <div className="templatePreviewBody">
                      <p>{draft.guidancePrompt}</p>
                      {draft.sections.length > 0 && (
                        <>
                          <h4>Starting sections</h4>
                          <ol>
                            {draft.sections.map((section) => (
                              <li key={section.title}>{section.title}</li>
                            ))}
                          </ol>
                          <p className="templatePreviewNote">
                            The sections start empty. Add your own lessons and resources.
                          </p>
                        </>
                      )}
                      <h4>Writing prompts</h4>
                      <dl>
                        {Object.entries(draft.fieldPrompts).map(([field, prompt]) => (
                          <div key={field}>
                            <dt>{fieldLabels[field] ?? "Details"}</dt>
                            <dd>{prompt}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </details>
                  {area.audience === "academy" && (
                    <div className="templateActions">
                      <a
                        className="templatePrimaryAction"
                        href={`/course-studio?template=${encodeURIComponent(template.id)}`}
                      >
                        Start in Course Studio
                        <span className="templateVisuallyHidden">: {template.label}</span>
                      </a>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <aside className="templateWorkspaceNote" aria-label="Working with templates">
        <p>
          <strong>Make the starting point your own.</strong> Replace prompts with confirmed details
          and review your work before saving or submitting it. Course publication follows the
          existing review process.
        </p>
      </aside>
    </main>
  );
}
