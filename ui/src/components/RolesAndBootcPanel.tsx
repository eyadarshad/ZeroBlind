import React, { useState } from 'react'
import { CodeTerminal } from './ui/CodeTerminal'
import { SectionHeader } from './ui/SectionHeader'

const DELIVERY_TRACKS = [
  {
    index: '01',
    id: 'v1-packer',
    title: 'ZeroBlind Golden Images + Declarative Ansible (v1.0 Default)',
    subtitle: 'Zero-learning-curve model for 2–5 person university and institutional IT teams',
    specs: [
      'Runs on x86-64-v2 hardware across Hyper-V Gen-2, VMware vSphere, and KVM/libvirt',
      'Single authoritative playbook (ansible/playbooks/site.yml) + scheduled OpenSCAP drift checks',
      'TPM 2.0 PCR 7 LUKS2 disk binding with temporary Kickstart build passphrase purged in %post',
      'Physical USB offline Root CA & recovery key escrow (E:\\HSP-ESCROW)'
    ],
    snippet: `# Build verified ZeroBlind Rocky Linux 9.9 golden image + OpenSCAP ARF bundle
bash build/packer/build-golden-image.sh gw --sign

# Reconcile multi-node ZeroBlind fleet over SSH from bastion controller
ansible-playbook -i ansible/inventory/hosts.ini ansible/playbooks/site.yml`
  },
  {
    index: '02',
    id: 'v2-bootc',
    title: 'ZeroBlind Atomic OCI OS Images via bootc + Keylime Attestation (v2.0)',
    subtitle: 'Transactional image-mode upgrades with cryptographic A/B rollback and TPM measured boot',
    specs: [
      'Immutable /usr built from build/bootc/Containerfile.rocky9-hsp (AlmaLinux/Rocky 9 bootc base)',
      'Eliminates package-level configuration drift across fleet upgrades',
      'Instant GRUB health-gated rollback via sudo bootc rollback',
      'Continuous Keylime TPM 2.0 PCR 0–7 + Linux IMA runtime integrity attestation'
    ],
    snippet: `# Build v2.0 ZeroBlind atomic bootc OCI image for Web Gateway role
bash build/bootc/build-bootc.sh gw localhost/zeroblind-rocky9-bootc:gw

# Transactional host upgrade or instant rollback
sudo bootc upgrade && sudo systemctl reboot
sudo bootc rollback`
  }
] as const

export function RolesAndBootcPanel(): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<'v1-packer' | 'v2-bootc'>('v1-packer')
  const active = DELIVERY_TRACKS.find((t) => t.id === selectedId) ?? DELIVERY_TRACKS[0]

  return (
    <div>
      <SectionHeader
        index="0.5"
        category="ZEROBLIND FLEET DELIVERY, ATTESTATION & TELEMETRY"
        thesisPrimary="Packer and Ansible today."
        thesisSecondary="Transactional ZeroBlind bootc images when your fleet scales."
      />

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="hsp-panel divide-y divide-[#DDD5C7] overflow-hidden lg:col-span-6">
          {DELIVERY_TRACKS.map((track) => {
            const isSelected = track.id === active.id
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => setSelectedId(track.id)}
                aria-pressed={isSelected}
                className={`flex w-full items-start justify-between gap-4 px-5 py-5 text-left transition-colors ${
                  isSelected ? 'bg-[#F9ECE7]' : 'bg-[#FFFFFF] hover:bg-[#FAF8F4]'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 ${isSelected ? 'bg-[#B85032]' : 'bg-[#C2B6A3]'}`}
                    />
                    <h3 className="text-base font-semibold text-[#181614]">{track.title}</h3>
                  </div>
                  <p className="mt-1 text-xs text-[#696158]">{track.subtitle}</p>
                  {isSelected && (
                    <ul className="mt-3.5 space-y-1.5 border-t border-[#DDD5C7] pt-3">
                      {track.specs.map((s) => (
                        <li key={s} className="flex items-start gap-2 text-xs text-[#3D3833]">
                          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#236B48]" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <span className="font-mono-tech shrink-0 text-sm font-medium text-[#696158]">/{track.index}</span>
              </button>
            )
          })}
        </div>

        <div className="lg:col-span-6">
          <CodeTerminal
            title={active.id === 'v1-packer' ? 'build/packer/rocky9-hsp.pkr.hcl' : 'build/bootc/Containerfile.rocky9-hsp'}
            code={active.snippet}
            ariaLabel="Copy ZeroBlind build and deployment commands"
          />
        </div>
      </div>
    </div>
  )
}
