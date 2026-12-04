-- Where a robot's Background Processes run: in the Windows session of the
-- robot's account (as before), or in Session 0, which needs nobody logged on.
ALTER TABLE robots
    ADD COLUMN background_session_mode TEXT NOT NULL DEFAULT 'UserSession'
        CONSTRAINT ck_robots_background_session_mode
            CHECK (background_session_mode IN ('UserSession', 'Session0RobotAccount', 'Session0LocalService'));
