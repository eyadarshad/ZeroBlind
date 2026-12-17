-- Run once locally as postgres on hsp-db (10.30.0.20):
--   sudo -u postgres psql -v app_pass="'YOUR_STRONG_RANDOM_PASSWORD'" -f db-init-least-privilege.sql
--
-- Matches existing pg_hba-hsp.conf policy:
--   hostssl hsp_app_db hsp_app_user 10.30.0.0/24 scram-sha-256

CREATE ROLE hsp_app_user
    WITH LOGIN
    NOSUPERUSER
    NOCREATEDB
    NOCREATEROLE
    NOINHERIT
    PASSWORD :app_pass;

CREATE DATABASE hsp_app_db
    OWNER hsp_app_user
    ENCODING 'UTF8'
    TEMPLATE template0;

REVOKE ALL ON DATABASE hsp_app_db FROM PUBLIC;
GRANT CONNECT ON DATABASE hsp_app_db TO hsp_app_user;
