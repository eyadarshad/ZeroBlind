export interface RoleSpec {
  id: 'gw' | 'db' | 'mgmt' | 'vault' | 'tap' | 'idp' | 'dns' | 'app'
  badge: string
  name: string
  hostname: string
  mgmtIp: string
  privIp: string
  ingressSummary: string
  trustZone:
    | 'Public Edge'
    | 'Private Data'
    | 'Management Bastion'
    | 'Forensic Vault'
    | 'Out-of-Band Sensor'
    | 'Internal Identity'
    | 'Internal Core'
    | 'Application Tier'
  portsAllowed: string[]
  macPolicy: string
  luksMode: string
  summary: string
  deployCmd: string
}

export interface OscapRule {
  id: string
  domain: string
  title: string
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM'
  stockStatus: 'FAIL' | 'PASS'
  hspStatus: 'PASS' | 'EXCEPTION'
  controlRef: string
}

export interface TelemetryEvent {
  id: string
  ts: string
  node: string
  source: 'Wazuh FIM' | 'mTLS rsyslog' | 'auditd' | 'OpenSCAP' | 'Restic'
  severity: 'INFO' | 'HIGH' | 'CRITICAL'
  message: string
}

export const HSP_ROLES: RoleSpec[] = [
  {
    id: 'gw',
    badge: 'Role A',
    name: 'Public Web Gateway',
    hostname: 'hsp-gw',
    mgmtIp: '10.20.0.11',
    privIp: '10.30.0.11',
    ingressSummary: 'TLS :443, SSH(VLAN 20)',
    trustZone: 'Public Edge',
    portsAllowed: ['80/tcp (HTTPS redirect only)', '443/tcp (TLS 1.2/1.3)', '22/tcp (Mgmt VLAN 20 only)'],
    macPolicy: 'SELinux Enforcing (httpd_t + hsp_gateway.pp)',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7 + Off-Host Escrow',
    summary:
      'Terminates public TLS 1.2/1.3 traffic, applies HSTS/CSP headers and connection rate limits, and forwards requests exclusively to isolated private backend addresses.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role gw'
  },
  {
    id: 'db',
    badge: 'Role B',
    name: 'Private PostgreSQL',
    hostname: 'hsp-db',
    mgmtIp: '10.20.0.20',
    privIp: '10.30.0.20',
    ingressSummary: 'PG :5432(VLAN 30), SSH(20)',
    trustZone: 'Private Data',
    portsAllowed: ['5432/tcp (10.30.0.0/24 TLS + SCRAM-SHA-256)', '22/tcp (Mgmt VLAN 20 only)'],
    macPolicy: 'SELinux Enforcing (postgresql_t + hsp_database.pp)',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7 (or manual console passphrase)',
    summary:
      'Operates without a public network interface. Requires TLS and SCRAM-SHA-256 authentication on VLAN 30, blocks remote superuser logins, and verifies encrypted pg_dumpall backups.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role db'
  },
  {
    id: 'mgmt',
    badge: 'Role C',
    name: 'Management Bastion',
    hostname: 'hsp-mgmt',
    mgmtIp: '10.20.0.10',
    privIp: 'None',
    ingressSummary: 'SSH :22, :9443(127.0.0.1)',
    trustZone: 'Management Bastion',
    portsAllowed: ['22/tcp (Ed25519 + MFA on VLAN 20)', '6514/tcp (mTLS rsyslog)', '1514-1515/tcp (Wazuh)', '9443/tcp (127.0.0.1 loopback only)'],
    macPolicy: 'SELinux Enforcing (syslogd_t + hsp_mgmt.pp)',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7 + Off-Host Escrow',
    summary:
      'Centralizes administrative SSH access with sudo PTY input/output recording, hosts the internal X.509/SSH authority and Wazuh manager, and binds the web portal strictly to loopback.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role mgmt'
  },
  {
    id: 'vault',
    badge: 'Role V',
    name: 'Forensic Flight Recorder',
    hostname: 'hsp-vault',
    mgmtIp: '10.20.0.18',
    privIp: 'Ingest-Only',
    ingressSummary: 'mTLS :6514 (0 SSH ports)',
    trustZone: 'Forensic Vault',
    portsAllowed: ['6514/tcp (Ingest-Only x509/name mTLS)', 'sshd.service masked (Console 2-of-N quorum only)'],
    macPolicy: 'SELinux Enforcing (hsp_vault.pp) + WORM chattr +a/+i',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7 + Hardware ECDSA P-256 Sealer',
    summary:
      'Physically and logically separated from the management bastion. Masks SSH, ingests auditd and heartbeat streams over mutual TLS, and seals 60-second RFC 6962 Merkle batches.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role vault'
  },
  {
    id: 'tap',
    badge: 'Role T',
    name: 'Out-of-Band Zeek Tap',
    hostname: 'hsp-tap',
    mgmtIp: '10.20.0.19',
    privIp: 'SPAN RX Only',
    ingressSummary: 'Promiscuous RX (0 IP)',
    trustZone: 'Out-of-Band Sensor',
    portsAllowed: ['eth1 IP-less Promiscuous RX (TX disabled)', '22/tcp (from hsp-mgmt 10.20.0.10 only)'],
    macPolicy: 'SELinux Enforcing + nftables eth1 L3 drop',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7',
    summary:
      'Captures switch-mirrored frames passively via Zeek and Suricata to measure exact outbound byte volumes and establish whether any TCP sessions reached hsp-db:5432.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role tap'
  },
  {
    id: 'idp',
    badge: 'Role D',
    name: 'Identity Provider (OIDC/LDAPS)',
    hostname: 'hsp-idp',
    mgmtIp: '10.20.0.15',
    privIp: '10.30.0.15',
    ingressSummary: 'OIDC :443, LDAPS :636',
    trustZone: 'Internal Identity',
    portsAllowed: ['443/tcp (Internal OIDC)', '636/tcp (LDAPS)', '88/464 (Kerberos)', '22/tcp (Mgmt VLAN 20)'],
    macPolicy: 'SELinux Enforcing + Rootless Podman',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7',
    summary:
      'Isolates directory authentication and OIDC token issuance from public web ingress and relational database storage.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role idp'
  },
  {
    id: 'dns',
    badge: 'Role E',
    name: 'DNSSEC Validating Resolver',
    hostname: 'hsp-dns',
    mgmtIp: '10.20.0.12',
    privIp: 'None',
    ingressSummary: 'DNS :53 (Internal ACL)',
    trustZone: 'Internal Core',
    portsAllowed: ['53/udp+tcp (Internal VLAN ACLs only)', '22/tcp (Mgmt VLAN 20 only)'],
    macPolicy: 'SELinux Enforcing (named_t / Unbound)',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7',
    summary:
      'Validates DNSSEC signatures with Unbound, enforces QNAME minimization, and restricts recursion to internal subnets to prevent open-resolver amplification.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role dns'
  },
  {
    id: 'app',
    badge: 'Role F',
    name: 'Rootless Application Tier',
    hostname: 'hsp-app',
    mgmtIp: '10.20.0.16',
    privIp: '10.30.0.16',
    ingressSummary: 'HTTP :8080 (from hsp-gw)',
    trustZone: 'Application Tier',
    portsAllowed: ['8080/tcp (from hsp-gw 10.30.0.11 only)', '22/tcp (Mgmt VLAN 20 only)'],
    macPolicy: 'SELinux Enforcing + Read-Only Rootless Quadlet',
    luksMode: 'LUKS2 + TPM 2.0 PCR 7',
    summary:
      'Executes application containers under unprivileged UIDs with read-only root filesystems and dropped Linux capabilities via systemd Quadlet units.',
    deployCmd: 'sudo bash scripts/install-hsp.sh --role app'
  }
]

export const SAMPLE_OSCAP_RULES: OscapRule[] = [
  { id: 'xccdf_rule_selinux_state', domain: 'MAC', title: 'Ensure SELinux state is Enforcing across boot and runtime', severity: 'CRITICAL', stockStatus: 'PASS', hspStatus: 'PASS', controlRef: 'CIS 1.3.1.4' },
  { id: 'xccdf_rule_sshd_disable_root_login', domain: 'Identity', title: 'Disable direct SSH root login (PermitRootLogin no)', severity: 'CRITICAL', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'CIS 5.1.20' },
  { id: 'xccdf_rule_sshd_password_auth', domain: 'Identity', title: 'Require public-key authentication and disable SSH password login', severity: 'CRITICAL', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'CIS 5.1.18' },
  { id: 'xccdf_rule_nftables_default_drop', domain: 'Network', title: 'Enforce default-drop nftables input and forward chains', severity: 'CRITICAL', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'CIS 4.2.4' },
  { id: 'xccdf_rule_sudo_io_logging', domain: 'Audit', title: 'Enable sudo use_pty, log_input, log_output, and /var/log/sudo.log', severity: 'HIGH', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'CIS 5.2.3' },
  { id: 'xccdf_rule_rsyslog_mtls_offhost', domain: 'Telemetry', title: 'Stream audit and syslog records off-host over x509/name mutual TLS', severity: 'HIGH', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'NIST AU-9' },
  { id: 'xccdf_rule_aide_daily_timer', domain: 'Integrity', title: 'Initialize AIDE cryptographic file database and daily verification timer', severity: 'HIGH', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'CIS 6.3.1' },
  { id: 'xccdf_rule_luks2_tpm2_fde', domain: 'Storage', title: 'Bind LUKS2 full-disk encryption to TPM 2.0 PCR 7 and purge build key', severity: 'HIGH', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'NIST SC-28' },
  { id: 'xccdf_rule_kernel_unpriv_bpf', domain: 'Kernel', title: 'Restrict unprivileged eBPF syscalls (kernel.unprivileged_bpf_disabled=1)', severity: 'MEDIUM', stockStatus: 'FAIL', hspStatus: 'PASS', controlRef: 'KSPP' },
  { id: 'xccdf_rule_fips_140_validation', domain: 'Crypto', title: 'Hardware FIPS 140-3 validated module (documented v1 scope waiver)', severity: 'MEDIUM', stockStatus: 'FAIL', hspStatus: 'EXCEPTION', controlRef: 'EXC-001' }
]

export const SAMPLE_TELEMETRY: TelemetryEvent[] = [
  { id: 'ev-1', ts: '15:42:08 UTC', node: 'hsp-mgmt', source: 'OpenSCAP', severity: 'INFO', message: 'Evaluated ssg-rl9-ds.xml tailored profile; 0 unresolved CRITICAL findings' },
  { id: 'ev-2', ts: '15:40:51 UTC', node: 'hsp-gw', source: 'mTLS rsyslog', severity: 'INFO', message: 'Completed x509/name mutual-TLS handshake from hsp-gw.hsp.local (10.20.0.11:6514)' },
  { id: 'ev-3', ts: '15:38:19 UTC', node: 'hsp-db', source: 'Restic', severity: 'INFO', message: 'Encrypted pg_dumpall archive written and verified (read-data-subset=5%)' },
  { id: 'ev-4', ts: '15:35:04 UTC', node: 'hsp-gw', source: 'Wazuh FIM', severity: 'HIGH', message: 'Recorded unauthorized read attempt on /etc/sudoers; audit key hsp_sudoers sealed' },
  { id: 'ev-5', ts: '15:31:44 UTC', node: 'hsp-db', source: 'auditd', severity: 'INFO', message: 'Kernel audit rules locked (-e 2); PostgreSQL TLS listener active on 10.30.0.20:5432' }
]
