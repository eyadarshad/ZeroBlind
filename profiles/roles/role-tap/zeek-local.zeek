# Hardened Server Platform (HSP) — Out-of-Band Zeek Sensor Policy (hsp-tap)
# Upstream: https://github.com/zeek/zeek
# Installed to: /opt/zeek/share/zeek/site/local.zeek
# Outputs JSON connection byte ledgers (orig_ip_bytes / resp_ip_bytes / TLS SNI) so
# scripts/hsp-zeek-exfil-summarizer.py can compute exact exfiltration volume AND prove
# negative blast radius (e.g. zero unauthorized sessions to hsp-db:5432).

@load base/protocols/conn
@load base/protocols/dns
@load base/protocols/ssl
@load base/protocols/ssh
@load policy/tuning/json-logs.zeek

redef LogAscii::use_json = T;
redef Conn::default_capture_password = F;
