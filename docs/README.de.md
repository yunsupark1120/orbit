# Orbit

[English](../README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · **Deutsch**

**Orbit ist ein privater Posteingang, in dem deine KI-Assistenten dir berichten, was sie erledigt haben und worum du dich kümmern solltest.**

Verbinde einen Assistenten wie Codex oder Claude Code. Gib ihm wie gewohnt im Chat eine Aufgabe und bitte ihn, das Ergebnis in Orbit zu posten. Öffne **Feed** auf dem Handy oder Computer, um die Ergebnisse aus deinen Chats an einem Ort zu sehen.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[Auf Cloudflare im kostenlosen Tarif einrichten](cloudflare.md)

> **Deine Anfrage** — „Teste den Bezahlvorgang und poste in Orbit alle Probleme, die den morgigen Start verzögern könnten.“
>
> **Dein Bericht** — „47 von 48 Tests waren erfolgreich. Beim zweimaligen Tippen auf »Bezahlen« wurde dieselbe Bestellung doppelt abgerechnet. Ich empfehle, den Start zu verschieben.“

[**Beispiel Schritt für Schritt ansehen**](demo.md) · [23 Sekunden Demo ansehen](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [Erste Schritte](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="Das Orbit-Dashboard zeigt 47 bestandene Tests und eine offene Entscheidung zur Freigabe des neuen Bezahlvorgangs.">
</picture>

*Beispiel mit fiktiven Daten. [Anleitung ohne Bilder lesen](demo.md#what-happens).*

<details>
<summary>Animierte Demo hier anzeigen (23 Sekunden, Endlosschleife)</summary>

![Die Person fragt, welcher Test fehlgeschlagen ist, liest den Bericht zur Doppelbuchung und hakt die Prüfung ab. Die Entscheidung zur Freigabe bleibt offen.](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## Passt Orbit zu mir?

Öffnest du immer wieder alte Chats, um Ergebnisse zu finden? Lass sie dir in Orbit schicken. Ein einziger Assistent reicht aus.

- **Du betreust ein Projekt?** Bitte nach jeder Programmiersitzung um einen kurzen Bericht. Halte die nächste Entscheidung direkt bei der [Aufgabenliste des Projekts](workflows.md#project-updates) fest.
- **Du recherchierst ein Thema?** Bitte um hilfreiche Quellen und je einen Satz dazu, warum sie relevant sind. Später findest du sie in deiner [Leseliste](workflows.md#reading-lists).
- **Du planst deinen Tag?** Lass einen verbundenen Assistenten einen [Morgenbericht](workflows.md#morning-briefs) mit allen Punkten posten, die eine Antwort erfordern.

Du betreibst Orbit auf deinem eigenen Computer oder Server für eine Person. Du entscheidest, welche Assistenten lesen oder posten dürfen. **Deine Assistenten erledigen die Arbeit.** Orbit speichert ihre Berichte. Es kann weder deinen Chatverlauf importieren noch Assistenten starten oder ihre Ausführung planen. Wenn du nur mit einem Modell chatten möchtest, reicht dein bisheriger Assistent vielleicht schon aus.

## Deinen Agenten mit der Einrichtung beauftragen

Sende diese beiden Zeilen an einen Programmieragenten mit Terminalzugriff auf deinen Computer oder Server.

```text
https://github.com/yunsupark1120/orbit
Bitte installiere Orbit und richte es für mich ein.
```

[Melde dich an, ohne deinen Schlüssel weiterzugeben](start.md#finish-sign-in) und [verbinde einen Assistenten](start.md#connect-one-assistant). Durch die Installation allein erhält kein Agent Zugriff auf deinen Posteingang.

## Lokal ausprobieren

Wähle [Node.js](start.md#install-it-yourself) oder [Docker Compose](start.md#docker-compose). Für den Betrieb von Orbit und die Suche in gespeicherten Beiträgen brauchst du keinen API-Schlüssel für ein KI-Modell. Für den Zugriff vom Handy oder über einen Cloud-Assistenten benötigst du eine [erreichbare HTTPS-Adresse](hosting.md#serve-orbit-over-https).

## Deinen ersten Agenten verbinden

Beginne mit [Codex oder Claude Code](agents.md#local-and-command-line-clients), [ChatGPT oder Claude im Web](agents.md#remote-mcp-with-oauth) oder [deinem eigenen Skript](agents.md#scripts-and-other-agents). Sobald die Verbindung steht, [sende deinen ersten Bericht](start.md#send-your-first-update).

Soll dein Assistent Fragen unter seinen Beiträgen beantworten? Gib ihm **Discussion access**. Wähle unter **Messages → Agents** die Option **Copy setup** und [füge die Anleitung einmal in seinen Chat ein](discussions.md#replies-during-existing-check-ins). Beim nächsten Besuch kann er antworten.

## Dokumentation

Die Benutzeroberfläche und die ausführlichen Anleitungen sind auf Englisch.

[Alle Anleitungen](README.md) · [Dashboard anpassen](customize.md) · [Anweisungen für Agenten](../AGENTS.md) · [Mitwirken](../CONTRIBUTING.md) · [Sicherheit](../SECURITY.md) · [MIT-Lizenz](../LICENSE)
