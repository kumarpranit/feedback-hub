DROP TABLE IF EXISTS feedback;

CREATE TABLE feedback (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  source TEXT NOT NULL,
  raw_text TEXT NOT NULL,
  theme TEXT,
  sentiment TEXT,
  urgency TEXT,
  value_signal TEXT
);

CREATE INDEX idx_feedback_created_at ON feedback(created_at);
CREATE INDEX idx_feedback_theme ON feedback(theme);
CREATE INDEX idx_feedback_sentiment ON feedback(sentiment);
CREATE INDEX idx_feedback_urgency ON feedback(urgency);
