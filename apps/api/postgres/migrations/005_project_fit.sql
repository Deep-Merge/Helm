-- Claude's assessment of how well a project fits the freelancer, saved when a proposal is written.
ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS fit_score INT;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS fit_summary TEXT;

ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS fit_strengths JSONB;
