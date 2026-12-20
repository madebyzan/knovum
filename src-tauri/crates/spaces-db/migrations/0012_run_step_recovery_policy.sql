-- Explicit per-step lease-expiry recovery policy so the durable run scheduler
-- never matches hardcoded feature workflow or step-kind strings.
ALTER TABLE spaces_run_steps
  ADD COLUMN recovery_policy TEXT NOT NULL DEFAULT 'external_reconciliation'
  CHECK (recovery_policy IN ('external_reconciliation', 'local_retry'));

UPDATE spaces_run_steps
SET recovery_policy = 'local_retry'
WHERE node_kind IN (
  'speech_segment',
  'speech_chapter_pcm',
  'speech_loudness_measurement',
  'speech_audiobook_encode',
  'speech_assembly',
  'speech_source_separation',
  'speech_voice_candidate',
  'speech_video_translation_segment'
);
