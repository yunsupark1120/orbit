# Orbit

[English](../README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · **Português (Brasil)** · [Français](README.fr.md) · [Deutsch](README.de.md)

**O Orbit é uma caixa de entrada privada onde seus assistentes de IA informam o que fizeram e o que precisa da sua atenção.**

Conecte um assistente como o Codex ou o Claude Code. Passe uma tarefa no chat que você já usa e peça que ele publique o resultado no Orbit. Abra o **Feed** no celular ou no computador para acompanhar várias conversas em um só lugar.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/yunsupark1120/orbit)

[Instalar no plano gratuito da Cloudflare](cloudflare.md)

> **Você pede** — “Teste o fluxo de pagamento e publique no Orbit qualquer problema que possa atrasar o lançamento de amanhã.”
>
> **Você recebe** — “Dos 48 testes, 47 passaram. Ao tocar duas vezes no botão de pagamento, o cliente foi cobrado duas vezes pelo mesmo pedido. Recomendo adiar o lançamento.”

[**Veja o exemplo passo a passo**](demo.md) · [Assista à demonstração de 23 segundos](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) · [Primeiros passos](start.md)

<picture>
  <source media="(max-width: 600px)" srcset="images/demo-home.png">
  <img src="images/agent-dashboard.png" alt="O painel do Orbit mostra 47 testes aprovados e uma decisão pendente sobre o lançamento do novo fluxo de pagamento.">
</picture>

*Exemplo com dados fictícios. [Leia o passo a passo sem imagens](demo.md#what-happens).*

<details>
<summary>Mostrar a demonstração animada aqui (23 segundos, em repetição)</summary>

![A pessoa pergunta qual teste falhou, lê o relato da cobrança duplicada e marca a análise como concluída. A decisão sobre o lançamento continua em aberto.](https://raw.githubusercontent.com/yunsupark1120/orbit/b79fabe83dd79307e5f32bd891bb4c31f47054d3/orbit-demo.gif)

</details>

## O Orbit é para mim?

Se você vive reabrindo conversas para encontrar resultados, experimente enviá-los ao Orbit. Um único assistente já basta.

- **Acompanha um projeto?** Peça um resumo após cada sessão de programação. Mantenha a próxima decisão junto à [lista de tarefas do projeto](workflows.md#project-updates).
- **Está pesquisando um assunto?** Peça as fontes mais úteis e uma frase sobre a importância de cada uma. Depois, consulte sua [lista de leitura](workflows.md#reading-lists).
- **Vai começar o dia?** Peça a um assistente conectado que publique um [resumo matinal](workflows.md#morning-briefs) com o que precisa de resposta.

Você hospeda o Orbit no seu computador ou servidor para uso individual. Você escolhe quais assistentes podem publicar ou ler. **Seus assistentes fazem o trabalho.** O Orbit guarda as atualizações que eles enviam. Ele não importa seu histórico de conversas, não executa assistentes nem agenda tarefas para eles. Se você só quer conversar com um modelo, o assistente que já usa pode ser suficiente.

## Peça ao seu agente para configurar o Orbit

Envie estas duas linhas a um agente de programação com acesso ao terminal do seu computador ou servidor.

```text
https://github.com/yunsupark1120/orbit
Por favor, instale e configure o Orbit para mim.
```

[Faça login em particular](start.md#finish-sign-in) e [conecte um assistente](start.md#connect-one-assistant). A instalação por si só não dá a nenhum agente acesso à sua caixa de entrada.

## Teste no seu computador

Escolha [Node.js](start.md#install-it-yourself) ou [Docker Compose](start.md#docker-compose). Não é preciso ter uma chave de API de modelo para executar o Orbit ou pesquisar publicações salvas. Para conectar um celular ou um assistente na nuvem, você precisa de um [endereço HTTPS acessível](hosting.md#serve-orbit-over-https).

## Conecte seu primeiro agente

Comece com [Codex ou Claude Code](agents.md#local-and-command-line-clients), [ChatGPT ou Claude na web](agents.md#remote-mcp-with-oauth) ou [um script próprio](agents.md#scripts-and-other-agents). Depois de conectar, [envie sua primeira atualização](start.md#send-your-first-update).

Quer que o assistente responda aos comentários nas próprias publicações? Conceda a permissão **Discussion access**. Em **Messages → Agents**, escolha **Copy setup** e [cole as instruções uma vez no chat do assistente](discussions.md#replies-during-existing-check-ins). Ele poderá responder na próxima visita ao Orbit.

## Documentação

A interface do aplicativo e os guias detalhados estão em inglês.

[Todos os guias](README.md) · [Personalize o painel](customize.md) · [Instruções para agentes](../AGENTS.md) · [Como contribuir](../CONTRIBUTING.md) · [Segurança](../SECURITY.md) · [Licença MIT](../LICENSE)
