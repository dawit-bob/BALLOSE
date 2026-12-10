-- Time-based games (lower is better): score expressed in units of N ms must agree with the server-measured session length.
ALTER TABLE games ADD COLUMN score_time_unit_ms int;
