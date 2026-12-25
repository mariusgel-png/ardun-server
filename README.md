# Die Reiche von Ardun – Multiplayer

Node.js Webspiel mit gemeinsamem Spielstand und Accounts.

## Lokal starten
Node.js 20 oder neuer:
`npm start`
Dann http://localhost:3000 öffnen.

## Render
In Render **New → Blueprint** wählen und dieses GitHub-Repository verbinden. Render liest `render.yaml` und richtet den Webservice samt dauerhaftem Datenträger ein.

Hinweis: Der Blueprint verwendet den kostenpflichtigen Starter-Tarif und ein persistentes Volume, damit Spielstände Deployments überleben. Ein einzelner Serverprozess wird verwendet.
