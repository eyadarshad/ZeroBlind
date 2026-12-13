import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

const DELIVERY_TRACKS = [
  {
    index: '01',
    id: 'v1-packer',
    title: 'Packer Golden Images + Declarative Ansible (v1.0 Default)',
    subtitle: 'Zero-learning-curve model for 2–5 person university and institutional IT teams',
    specs: [
      'Runs on x86-64-v2 hardware across Hyper-V Gen-2, VMware vSphere, and KVM/libvirt',
      'Single authoritative playbook (ansible/playbooks/site.yml) + scheduled OpenSCAP drift checks',
      'TPM 2.0 PCR 7 LUKS2 disk binding with temporary Kickstart build passphrase purged in %post',
      'Physical USB offline Root CA & recovery key escrow (E:\\HSP-ESCROW)'
    ],
    snippet: `# Build verified Rocky Linux 9.9 golden image + OpenSCAP ARF bundle
bash build/packer/build-golden-image.sh gw --sign

# Reconcile multi-node fleet over SSH from bastion controller
ansible-playbook -i ansible/inventory/hosts.ini ansible/playbooks/site.yml`
  },
  {
    index: '02',
    id: 'v2-bootc',
    title: 'Signed Atomic OCI OS Images via bootc + Keylime Attestation (v2.0)',
    subtitle: 'Transactional image-mode upgrades with cryptographic A/B rollback and TPM measured boot',
    specs: [
      'Immutable /usr built from build/bootc/Containerfile.rocky9-hsp (AlmaLinux/Rocky 9 bootc base)',
      'Eliminates package-level configuration drift across fleet upgrades',
      'Instant GRUB health-gated rollback via sudo bootc rollback',
      'Continuous Keylime TPM 2.0 PCR 0–7 + Linux IMA runtime integrity attestation'
    ],
    snippet: `# Build v2.0 atomic bootc OCI image for Web Gateway role
bash build/bootc/build-bootc.sh gw localhost/hsp-rocky9-bootc:gw

# Transactional host upgrade or instant rollback
sudo bootc upgrade && sudo systemctl reboot
sudo bootc rollback`
  }
] as const

export function RolesAndBootcPanel() {
  const [selectedId, setSelectedId] = useState<'v1-packer' | 'v2-bootc'>('v1-packer')
  const [copied, setCopied] = useState(false)

  const active = DELIVERY_TRACKS.find((t) => t.id === selectedId) ?? DELIVERY_TRACKS[0]

  const copySnippet = () => {
    navigator.clipboard?.writeText(active.snippet)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div>
      {/* Editorial Section Header (/0.5) */}
      <div className="border-b border-[#232830] pb-6">
        <div className="font-mono-tech text-xs text-[#858e9c]">
          /0.5 FLEET DELIVERY, ATTESTATION &amp; TELEMETRY
        </div>
        <h2 className="font-display mt-2 text-balance text-2xl font-semibold tracking-[-0.024em] text-[#f3f4f6] sm:text-[30px]">
          Packer and Ansible today.{' '}
          <span className="text-[#858e9c]">Transactional bootc images when your fleet scales.</span>
        </h2>
      </div>

      {/* Palantir-Style Indexed Selector Rows + Build Terminal */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="divide-y divide-[#232830] border-t border-b border-[#232830] lg:col-span-6">
          {DELIVERY_TRACKS.map((track) => {
            const isSelected = track.id === active.id
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => setSelectedId(track.id)}
                aria-pressed={isSelected}
                className={`flex w-full items-start justify-between gap-4 px-4 py-5 text-left transition-colors ${
                  isSelected ? 'bg-[#161a20]' : 'hover:bg-[#101317]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${isSelected ? 'bg-[#0071e3]' : 'bg-[#586170]'}`}
                    />
                    <h3 className="text-base font-semibold text-[#f3f4f6]">{track.title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-[#858e9c]">{track.subtitle}</p>
                  {isSelected && (
                    <ul className="mt-3.5 space-y-1.5 border-t border-[#232830] pt-3">
                      {track.specs.map((s) => (
                        <li key={s} className="flex items-start gap-2 text-xs text-[#c2c8d1]">
                          <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#2ea043]" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <span className="font-mono-tech shrink-0 text-sm text-[#858e9c]">/{track.index}</span>
              </button>
            )
          })}
        </div>

        <div className="hsp-terminal flex flex-col justify-between overflow-hidden lg:col-span-6">
          <div className="flex items-center justify-between border-b border-[#232830] bg-[#08090a] px-4 py-3">
            <span className="font-mono-tech text-xs text-[#858e9c]" translate="no">
              {active.id === 'v1-packer' ? 'build/packer/rocky9-hsp.pkr.hcl' : 'build/bootc/Containerfile.rocky9-hsp'}
            </span>
            <button
              type="button"
              onClick={copySnippet}
              aria-label="Copy build and deployment commands"
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[4px] border border-[#323944] bg-[#161a20] px-2.5 py-1 font-sans text-xs font-medium text-[#f3f4f6] transition-colors hover:bg-[#1d222a]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#2ea043]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy commands</span>
                </>
              )}
            </button>
          </div>
          <pre className="flex-1 overflow-x-auto p-5 text-xs leading-relaxed text-[#c2c8d1]" translate="no">
            {active.snippet}
          </pre>
        </div>
      </div>
    </div>
  )
}
