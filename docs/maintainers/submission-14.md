# Submission 14 — Bomberman 64: The Second Attack!

[lex-joy's submission and redistribution grant](https://github.com/grayhex/5GenSaves/issues/14) supplies an NTSC-U EverDrive 64 X7 cartridge save. Published credit is `lex-joy`, the contributor's GitHub login. The checked permission boxes grant redistribution and format preparation within the contributor's rights. Intake was reviewed on 4 December 2026.

The contributor describes all custom parts, Guardian Armor pieces and elemental stones collected, both Normal and Good endings attained, all Battle Mode maps unlocked, and every Battle Mode challenge completed. File 1 has Pommy reverted to his starting form. These are contributor-reported progress details.

The contributor reports a successful restore using an Analogue 3D and EverDrive 64 X7. Firmware, menu version, exact cartridge revision and restore steps were omitted. The catalog records that report in compatibility notes and links the issue. Status remains `format-validated`, with `hardware_tested=false`. Native Analogue 3D Memory restoration and SummerCart64 restoration require their own evidence.

## Source and identity

- Attachment URL: `https://github.com/user-attachments/files/35849837/Bomberman.64.-.The.Second.Attack.USA.zip`
- ZIP SHA-256: `ede5927ab6da23b789595c456dfb9bee25108dceffa8f6b7807d63b8aa052e8e`
- The ZIP contains one member, `Bomberman 64 - The Second Attack! (USA).eep`.
- EEPROM size is 512 bytes, matching EEPROM 4K.
- Original member and canonical SHA-256: `a1ffa0dc5e0b23d9d25dfe61d7f6787c728a1f3b8e0b1d42ef5fbc55e9667879`.
- Registry target is NBVE / NTSC-U, cartridge ID `3897882c`, revision `0` with `metadata-mapped` provenance. The submission does not establish a physical cartridge revision.
- Save ID is `community-issue-14`.

The original EEPROM bytes are preserved using the `everdrive-native` profile. The approved canonical file and three prepared packages are under `NTSC-U/3897882c/cartridge-save/community-issue-14/`. The SC64 export uses `.sav`, and the ED64 export uses `.eep`. The combined player ZIP contains their respective device directories. All three packages were checked against the canonical hash and exact directory members.

The historical save for this game has a different content identity. The contribution receives its own progress tab, author, source and packages.

## Repeat the review

Download the issue attachment outside the checkout with `scripts/fetch_submission.py`, then inspect it with `scripts/intake_submission.py`. Select the exact member with type `cartridge-save`, profile `everdrive-native`, and memory type `eeprom-4k`. Confirm that normalization preserves the original member bytes and the hashes above. Keep the original ZIP private to the review workspace; the original save payload is approved for repository hosting by the issue grant.

The additional content-audit receipt includes its own `checked_on` date. The report's initial-batch date remains 30 November 2026. A full future replay can provide this original ZIP with `audit_content.py --source-archive /private/submission-14.zip`, alongside the existing `--community-archive` and other required options. The auditor selects source archives by their declared SHA-256.
