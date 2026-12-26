# Tormenta20 Ficha Básica (PDF) → CriticalTable sheet

`tormenta20-ficha-basica-PDF-converter.js` is a table's converter script (docs/sheet-converter-script.md). It reads the
fillable PDF `Ficha_Basica_1.2.pdf` and makes a sheet with the lines of the Tormenta20 model sheet. Add it in Game master
panel → System → Sheets, or load a system file that holds it; then press ⇄ on the filled PDF.

- Totals (skills, Defesa) are worked out on the sheet. One that differs from the PDF's is told in the notes.
- Attacks: "Bônus Ataque" is what was typed less the skill's total, so the skill isn't counted twice.
- Spells: the PDF doesn't say the circle, so the script lists the book's by circle. Others go to the 1st, with a note.
- Spells, powers and items carry the name of the system's action (`from`): a table that has it fills in the rest.
- Equipment: "2x Corda", "Corda (2)" and "Corda, Mochila" are understood.
- Not in the PDF: experience and TO$.
- One way: later changes to the PDF don't reach the sheet, nor the other way round. Press ⇄ again for a new sheet.

Tests: `apps/web/test/pdf-tormenta20.test.ts`.
