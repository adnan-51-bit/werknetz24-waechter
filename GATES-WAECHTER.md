# Gates: Wächter auf Dashboard-Check umstellen

OWNS: lib/**, scripts/**, test/**, .github/workflows/waechter.yml, README.md, docs/**, GATES-WAECHTER.md

Scope: Der Wächter schreibt seinen Zustand als status.json (Dashboard-Quelle), meldet nur neue kritische Fehler sofort, sammelt Warnungen, sendet höchstens einen Tagesbericht pro Tag und zeigt einen Ausfall des Wächters nie als grün. Alle 7 bisherigen Prüfungen bleiben erhalten.

- [x] G1: Die 7 bisherigen Adressen sind unverändert in der Prüfliste (nur das Soll für sichtbar-lokal.de folgt der beobachteten Weiterleitung)
  CHECK: node --test --test-timeout=60000 test/pruefliste.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=fe4da6f0a76cf2fd650de5797341391ffb6d1c54b10039bac1c676266ade0bb1; exit=0; EXPECT=matched; output-sha256=514ea4646e8faf3053788fb03069017b0354a7e2b9521a5fa5eb031867c69a93; output-bytes=436; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G2: Benachrichtigungsregeln: normal still, Warnungen gesammelt, kritisch einmal, gleicher Fehler unterdrückt, Behebung schließt, Tagesbericht höchstens einmal pro Tag und nur mit Ereignissen
  CHECK: node --test --test-timeout=60000 test/regeln.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=e0e8cee934751cc8d98844a461060805cb7943b2bbf016b6c08cb3eaf45d0ba2; exit=0; EXPECT=matched; output-sha256=9db717517868c4621a7a9a179b07dd26aee67d7f7b1194ec858d76773a512791; output-bytes=1534; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G3: Anzeige-Leser: Ausfall, alter Stand, ungültige oder fehlende Datei und Zukunftszeit ergeben nie grün
  CHECK: node --test --test-timeout=60000 test/anzeige.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=3541b7357da0d61717128efbeba90508ebf87a927be0eaca12cb203103ee79a1; exit=0; EXPECT=matched; output-sha256=cad7ad856ec6236675b31b2cec0b8adbc4b9c1a4067233a24abad216427f194f; output-bytes=839; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G4: Lauf Ende zu Ende gegen lokale Attrappen (Ziel-Server und GitHub-Schnittstelle): Zustand geschrieben, Meldungen nur bei Bedarf, Probelauf schreibt nichts, Fehler beim Schreiben schlägt den Lauf fehl
  CHECK: node --test --test-timeout=120000 test/lauf.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=080d4f4bdd6f575e63bf22e955991a794cb0499c58b7313892db0036285c90ba; exit=0; EXPECT=matched; output-sha256=6bcccbc636aef87ccb37b306d7ecd451009684ed4ffc1c8cb264531304f3e461; output-bytes=1312; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G5: Keine Geheimnisse in Zustand, Meldungen, Zusammenfassung und Ausgabe (mit Positivkontrolle)
  CHECK: node --test --test-timeout=60000 test/geheimnisse.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=88ff4ef78ada8f63c8a39f2c7998b2bfc03dfde106281a1da3c2e504221feb7d; exit=0; EXPECT=matched; output-sha256=cbf98382c22c2bff77cd9140fa1f94a1f436bea77aa57a60832cdaeda470be86; output-bytes=544; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G6: Probelauf gegen die echten öffentlichen Adressen (nur GET, nichts wird geschrieben oder gemeldet)
  CHECK: node scripts/waechter.mjs --probe
  EXPECT: PROBE-ERGEBNIS: alle 7 Pruefungen ok
  EVIDENCE: automatic-evidence=v1; definition-sha256=83977ccb017e9da57fddda7c692991949954fb41001af93abc8a7796dfe88f04; exit=0; EXPECT=matched; output-sha256=03df93ec4dc48870ea315e5c745a68778116112b3981a8fde023a74b511c99a7; output-bytes=649; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [x] G7: Der Workflow erlaubt nur contents und issues, pinnt die Action, und der Probelauf bei Pull Requests schreibt nichts
  CHECK: node --test --test-timeout=60000 test/workflow.test.mjs
  EXPECT: /pass [1-9][0-9]*[\s\S]*fail 0/
  EVIDENCE: automatic-evidence=v1; definition-sha256=cf33891df91b389d2ef7b13405965d55e5989703454414f9d06f1a4f8536adab; exit=0; EXPECT=matched; output-sha256=eaa1483073f85e41c8d352dadd630f5839b514af9273f520a7af40d8f600a25d; output-bytes=543; shell=C:\WINDOWS\system32\cmd.exe; cwd=C:\Users\adnan\repos\werknetz24-waechter; path=acec4f04c2e5/27 entries

- [ ] G8: Online-Verhalten im GitHub-Lauf (Schreiben der Zustandsdatei, Anlegen und Schließen einer Meldung) ist erst nach Freigabe von Push und Lauf prüfbar
  EVIDENCE: pending
