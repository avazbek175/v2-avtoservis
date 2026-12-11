-- Legacy compatibility: debts.address stays in the database for old import
-- scripts, but the application no longer selects, validates or exports it.
COMMENT ON COLUMN debts.address IS 'legacy column: not used by v2 application code';
