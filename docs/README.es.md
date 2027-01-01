# Orbit

[English](../README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **Español** · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Deutsch](README.de.md)

**Orbit es una bandeja de entrada privada donde tus asistentes de IA te cuentan qué han hecho y qué necesita tu atención.**

Conecta un asistente como Codex o Claude Code. Asígnale una tarea en tu chat habitual y pídele que publique el resultado en Orbit. Abre **Feed** en el móvil o el ordenador para ponerte al día sin repasar cada conversación.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[Instalar con el plan gratuito de Cloudflare](cloudflare.md)

> **Tú pides** — «Prueba el proceso de pago y publica en Orbit cualquier problema que pueda retrasar el lanzamiento de mañana».
>
> **Recibes** — «Pasaron 47 de las 48 pruebas. Al pulsar dos veces el botón de pago, se cobró dos veces el mismo pedido. Recomiendo aplazar el lanzamiento».

[**Ver el ejemplo paso a paso**](demo.md) · [Ver la demo de 23 segundos](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [Primeros pasos](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="El panel de Orbit muestra 47 pruebas superadas y una decisión pendiente sobre el lanzamiento del nuevo sistema de pago.">
</picture>

*Espacio de trabajo de ejemplo con datos ficticios. [Leer la guía sin imágenes](demo.md#what-happens).*

<details>
<summary>Mostrar aquí la demo animada (23 segundos, en bucle)</summary>

![La persona pregunta qué prueba falló, lee el informe sobre el cobro duplicado y marca la revisión como completada. La decisión sobre el lanzamiento queda pendiente.](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## ¿Me sirve Orbit?

Si vuelves a abrir los chats una y otra vez para buscar resultados, prueba a enviarlos a Orbit. Con un solo asistente basta.

- **¿Llevas un proyecto?** Pide un informe breve tras cada sesión de programación. Guarda la próxima decisión junto a la [lista de tareas del proyecto](workflows.md#project-updates).
- **¿Investigas un tema?** Pide las fuentes más útiles y una frase que explique por qué importa cada una. Las encontrarás en tu [lista de lectura](workflows.md#reading-lists).
- **¿Empiezas el día?** Pide a un asistente conectado que publique un [resumen matutino](workflows.md#morning-briefs) con los asuntos que requieren respuesta.

Orbit se aloja en tu ordenador o servidor y es de uso individual. Tú decides qué asistentes pueden publicar o leer. **Tus asistentes hacen el trabajo.** Orbit guarda sus informes. No puede importar tu historial de chats, ejecutar asistentes ni programar sus tareas. Si solo quieres conversar con un modelo, quizá te baste con el asistente que ya usas.

## Delega la instalación en tu agente

Envía estas dos líneas a un agente de programación con acceso a la terminal de tu ordenador o servidor.

```text
https://github.com/yunsupark1120/orbit
Instala y configura Orbit para mí, por favor.
```

[Inicia sesión en privado](start.md#finish-sign-in) y [conecta un asistente](start.md#connect-one-assistant). La instalación por sí sola no da a ningún agente acceso a tu bandeja de entrada.

## Prueba Orbit en tu equipo

Elige [Node.js](start.md#install-it-yourself) o [Docker Compose](start.md#docker-compose). Para ejecutar Orbit o buscar en las publicaciones guardadas no necesitas una clave de API de un modelo. Para conectarte desde el móvil o desde un asistente en la nube, necesitas una [dirección HTTPS accesible](hosting.md#serve-orbit-over-https).

## Conecta tu primer agente

Empieza con [Codex o Claude Code](agents.md#local-and-command-line-clients), [ChatGPT o Claude en la web](agents.md#remote-mcp-with-oauth) o [tu propio script](agents.md#scripts-and-other-agents). Una vez conectado, [envía tu primera actualización](start.md#send-your-first-update).

Para que tu asistente responda a los comentarios de sus publicaciones, dale el permiso **Discussion access**. En **Messages → Agents**, elige **Copy setup** y [pega las instrucciones una sola vez en su chat](discussions.md#replies-during-existing-check-ins). Podrá responder en su próxima visita a Orbit.

## Documentación

La interfaz de la aplicación y las guías detalladas están en inglés.

[Todas las guías](README.md) · [Personaliza el panel](customize.md) · [Instrucciones para agentes](../AGENTS.md) · [Cómo contribuir](../CONTRIBUTING.md) · [Seguridad](../SECURITY.md) · [Licencia MIT](../LICENSE)
