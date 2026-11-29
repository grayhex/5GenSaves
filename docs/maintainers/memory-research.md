# Read-only Memory research

The first experiment targets **Mario Party 1, USA cartridge ID `025b1beb`**, following the owner's clarification. The reported firmware is **3DOS 1.7.0**. Mario Party 2 remains an optional inspector search profile for a future capture. Its distinct USA target ID is `6bb03f80`.

The owner supplied an original ZIP, containing a 9,009,664-byte PNG. Its SHA-256 is `630ad88179b03e6245a9b34dacda3d4166990bfcbd700a57f505df898345e1dd`. Read-only inspection passed all PNG chunk CRCs. Encoded metadata confirms `Mario Party`, `0x025b1beb` and `A3D FW 01_07_00__202611272359590000`. The machine-readable experiment record in `data/experiments/mario-party-1.json` stores the capture hash and observations. The original archive, PNG and state payload stay outside the public repository. No modified Memory has been produced.

## Public format observations

The referenced Ocarina editor and Majora studio describe original Analogue Memories as PNG containers with an `apmd` chunk, an uncompressed state payload of `0x810000` bytes, a `0x10000`-byte state prefix and 8 MiB of RDRAM. Recognized prefix magic is `Ultra-FP64_R01` or `Ultra-FP64_R02`. Some captures place state chunks after PNG `IEND` and include a 96-byte `Analogue3DAnalog` trailer. The owner's actual capture confirms this layout, with `Ultra-FP64_R02`, an 8,454,144-byte `apmd`, and 8,388,608 bytes of RDRAM starting at PNG offset 313,176. The format magic does not encode a confirmed 3DOS version.

The Ocarina editor locates a live SaveContext using game-specific structural tests, updates its game checksum and PNG chunk CRC, and writes a separate file. Its successful Zelda strategy cannot establish Mario Party offsets or live-buffer semantics. Majora studio also distinguishes source-derived field layouts, implementation checks and physical console tests. Public code availability and reported game-specific editing results provide research leads.

The two repositories were examined as the user's research references. A separate authoritative Retro64 Labs format specification or affiliation was not established during this task. The inspector was independently implemented from public PNG framing and the documented observations. No code from the game editors was incorporated. Their licensing statements require attention before any future source reuse. The Ocarina repository currently has an MIT LICENSE file alongside a README statement that no open-source license has been selected, and Majora's README also reserves general reuse permission. [Ocarina editor](https://github.com/gc9dd9gjpw-ai/Ocarina-Memory-Editor-Analogue-3D) · [Majora studio](https://github.com/gc9dd9gjpw-ai/majora-memory-studio).

## Inspector

```sh
.venv/bin/python scripts/inspect_memory.py '/path/to/original Memory.png' \
  --reported-firmware 1.7.0
```

The inspector opens its input read-only. It checks PNG chunk bounds and CRCs, header dimensions, screenshot/state framing, unique `apmd`, state magic and the recognized RDRAM layout. It parses supported chunks both before and after `IEND`, records trailer metadata, and reports the original SHA-256. Unsupported state layouts remain explicitly unrecognized. Normal screenshots without `apmd`, duplicate state chunks, corrupt CRCs, truncated data and unknown trailers are rejected. A final re-read checks that another process has not changed the file during inspection.

It reports a limited whitelist of game, source and firmware metadata. The actual file also contains an `A3DSignature` v0 field. Its semantics and verification have not been established, and the report always marks that signature unverified. Correct PNG CRCs do not establish authenticity or acceptance after editing.

It prints metadata and candidate addresses. It never writes a new Memory or exports the state payload. This avoids distributing captured memory that may contain game code or private data.

## Mario Party 1 experiment

First obtain and normalize the real historical EEPROM candidate.

```sh
.venv/bin/python scripts/materialize.py gamefaqs-1100 \
  --source /tmp/mario-party.1100.n64 --dest /tmp/a3d-saves
```

Then run the read-only search with an original capture supplied by the owner.

```sh
.venv/bin/python scripts/inspect_memory.py '/path/to/Mario Party Memory.png' \
  --game mario-party-1 --reported-firmware 1.7.0 \
  --save /tmp/a3d-saves/NTSC-U/025b1beb/cartridge-save/gamefaqs-1100/save.eep \
  > /tmp/mario-party-1-inspection.json
```

The EEPROM must be exactly 512 bytes and have the `HUDSON` prefix observed in the historical file. The experiment searches for the full EEPROM, a 32-byte header anchor and a short 6-byte signature in identity, pair-swapped and word-swapped byte order. It reports offsets within the state and PNG, and an RDRAM virtual address where applicable. Match lists are bounded and truncation is reported.

An exact match can be an EEPROM cache, an old buffer or a copied structure. An anchor match gives less evidence. No match can mean the game loads a different working representation. Neither result establishes an injection location. If a native capture contains the owner's ordinary progress, a different completed historical EEPROM is unlikely to match in full. Compare the owner's original cartridge EEPROM first when available.

Further research needs several original captures from this exact revision, controlled single-variable in-game changes, matching original EEPROM dumps, game-specific buffer and checksum analysis, and tests that distinguish captured runtime state from persistent EEPROM. A future writer would need to preserve container data, update applicable game checksums and `apmd` CRC, refuse ambiguous candidates, and undergo restoration testing on the exact console and firmware. No such writer is provided in this release.

## Validation boundaries

The historical GameShark EEPROM was extracted through a bounded page chain and independently checked by SHA-256. Container and candidate-search regression tests use explicitly artificial byte patterns outside the catalog. Those tests verify parser behavior, offsets, corruption handling and read-only operation. They provide no physical console validation.

The report remains `experimental`, `injection_validated = false`, and `hardware_tested = false`. The real read-only experiment completed with no full EEPROM or 32-byte header matches in any of the three orders. One raw `HUDSON` signature appeared at state offset `864432`, PNG offset `1112072`, corresponding to RDRAM address `0x800c30b0`. The 512-byte window there has SHA-256 `aba35423bbb2d5bf21d71a346804c4b24fba6804da394671c79defbf694802c2` and differs from the historical save at 345 byte positions. This is a candidate for further investigation. Its location applies only to this specific captured state. The candidate's live-buffer identity, game checksum semantics, opaque A3DSignature handling and restoration remain unvalidated.
