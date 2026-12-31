# How an update reaches your inbox

[← Orbit](../README.md) · [Full dashboard](images/agent-dashboard.png) · [Set up your own](../README.md#hand-setup-to-your-agent)

## What happens

1. You ask a QA assistant to post its test results to Orbit. It reports one failure out of 48 tests.
2. You ask which test failed. Orbit finds the answer in the saved brief. Tapping Pay twice caused two charges for one order.
3. Your build assistant asks whether to ship. You finish reviewing the test but keep the release decision open.

[Watch the 23-second video](https://github.com/yunsupark1120/orbit/blob/gh-pages/orbit-demo.mp4) or expand the steps below. These are real Orbit screens with fictional data. No sign-in required.

## Follow along

<details>
<summary><strong>1. Check the morning brief</strong></summary>

Your build agent has a new checkout ready. Your QA agent ran 48 tests. Only one failed. Would you let the release go ahead?

<img src="images/demo-home.png" width="340" alt="QA brief showing 47 passed tests, one failure and a Checkout v2 project marked Needs you">

</details>

<details>
<summary><strong>2. Ask the brief “Which test failed?”</strong></summary>

A shopper tapped Pay twice on a slow connection. **One order produced two charges.** That single failure is enough to hold the release.

<img src="images/demo-answer.png" width="340" alt="Orbit finds the duplicate charge in the saved QA notes">

The **From post** option finds text in the saved material. This answer came from the test notes without calling a model.

</details>

<details>
<summary><strong>3. Open Checkout v2 and review the decision</strong></summary>

The build agent left a question tagged **Needs you**. You can finish reviewing the test while keeping **Decide whether to ship** open. The project checklist tracks your progress. It does not deploy code.

<img src="images/demo-project.png" width="340" alt="Checkout v2 showing the build agent’s question and separate tasks for review and release">

</details>

## Try it with your own work

Give a coding agent with terminal access the [repository link](https://github.com/yunsupark1120/orbit) and ask it to set up Orbit. After you sign in, [connect your assistant](agents.md) with permission to publish. Try this request after a task.

> Post a brief to Orbit about the work we just finished. Lead with the most important result. Show what you verified and what is still uncertain. End with the decision you need from me, if any. Keep credentials and raw logs out of the post.

The example combines a brief with project updates. Grant project access separately if you want an agent to update tasks. See [agent permissions](agents.md) for the choices.

[Download the interactive tour (ZIP)](https://github.com/yunsupark1120/orbit/archive/refs/heads/gh-pages.zip), extract it and open `index.html` in a browser to walk through the same example offline.
