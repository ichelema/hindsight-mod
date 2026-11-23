# UI, reactive state e persistenza

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Le viste vengono restituite da `ui.render`. Ottenere gli elementi da `$.ui.resolve(e)`; `h` e `Fragment` sono il target JSX, non React/DOM. `Pane` e `AbovePrompt` sono le superfici principali.

Lo stato può essere una variabile di modulo, reactive state (`atom`, `read`, `update` con PluginState dichiarato) oppure store persistente. Il modulo perde variabili al reload; reactive state sopravvive al reload ma si resetta su clear/resume/branch; lo store è condiviso dalle sessioni del plugin.

Il render legge, non scrive reactive state. Spostare mutation nei callback o negli altri hook. Le letture reactive pilotano redraw; per dati ordinari usare `$.ui.invalidate('ui.render')`.

Usare `bodyColumns` e l’altezza utile del pane, non solo la viewport. `$.ui.open` può non trovare spazio: verificare isPlaced e prevedere una risposta testuale. Elementi: Box/Text/Button/Link/Code/Markdown, Input/Select, Client; Svg è Desktop, Raster/Image terminale.

`session.start` non si ripete su clear/resume/branch: reidratare tramite `classic.SessionStart` filtrato per clear/resume/fork. Un get/set nello store non è una transazione; `fs.write` non è atomico. Non usarli come distributed lock.

## Fonti

- [S16](https://code.claude.com/docs/en/plugins/mods/interface.md)
