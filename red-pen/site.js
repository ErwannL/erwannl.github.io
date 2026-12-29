// Mounts the assistant inside the existing page. Load it with:
//   <script type="module" src="site.js"></script>
// The page needs the mount markup from assistant-section.html.
import { App } from "./js/app.js";
import { mask } from "./js/engine.js";
import { SOURCES } from "./js/rules.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the visitor.
 */
export class AssistantMount {
  /**
   * The free model that Connect with OpenRouter sets up. The runtime's own default was
   * often over its limit (HTTP 429). This one reads the page with its tools.
   */
  static FREE_MODEL = "nvidia/nemotron-3.5-lightning:free";

  /**
   * The first chat message once the visitor has a key: what the assistant can do here.
   */
  static GREETING = "I marked the quote above. Ask me about any red note, a company number, or the dates that protect you after signing. When your builder replies, paste the reply here: I will tell you what is still open.";

  /**
   * The confirmation dialog's words for each irreversible action. Name each button after
   * what it does, so that "Cancel" never has two meanings. With no irreversible action,
   * leave this empty.
   */
  static DIALOGS = {
    erase_quote: {
      title: "Erase your quote?",
      sentence: "Red Pen forgets it. To see it again, you would have to paste it again.",
      confirm: "Erase it",
      decline: "Keep it",
    },
  };

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const { OpenRouterConnect } = await import("./runtime/openrouter-connect.js");
      OpenRouterConnect.MODEL = AssistantMount.FREE_MODEL;
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.maskOutgoing(booted.engine);
      AssistantMount.dress();
      App.page.assistant = { ready: () => !AssistantMount.needsKey(booted.engine), send: AssistantMount.send };
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "To chat, connect an AI below. OpenRouter has a free one. The buttons above work without it."
        : "The examiner is ready.";
      if (needsKey) {
        AssistantMount.offerFreeModel();
      } else {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Hide names, streets, phones, e-mails and bank numbers in what the visitor types or
   * pastes, before it reaches the AI provider. The chat still shows what they typed.
   *
   * :param engine: The runtime's engine.
   */
  static maskOutgoing(engine) {
    const run = engine.runTurn.bind(engine);
    engine.runTurn = async (text, options) => {
      const before = App.page.state.answered;
      try {
        return await run(AssistantMount.outgoing(text), options);
      } catch (error) {
        // A slow model can tick the notes and then run out of time. The work is done, so the
        // page reports it in its own words instead of showing only an error.
        const now = App.page.getOpenQuestions();
        if (!now.ok || App.page.state.answered === before) throw error;
        const list = (items) => items.map((e) => `- ${e.note}`).join("\n");
        return {text: `The AI model didn't finish its answer, but the page is up to date. Here is the page's own list.\n\n**Answered by your builder**\n${list(now.answeredByTheBuilder)}\n\n**Still open, ${now.stillOpen.length} points. The first ones:**\n${list(now.stillOpen.slice(0, 4))}\n\nThe French letter above now asks only what is still open.`};
      }
    };
    const stream = engine.streamTurn.bind(engine);
    engine.streamTurn = (text, options) => {
      const turn = stream(AssistantMount.outgoing(text), options);
      const steer = turn.steer?.bind(turn);
      if (steer) {
        turn.steer = (more) => steer(mask(more));
      }
      return turn;
    };
  }

  /**
   * Mask a message, and tell the examiner when it holds the builder's reply. Small models
   * otherwise explain the quote again instead of handing over to the letter writer.
   *
   * :param text: What the visitor typed.
   * :return: The text that goes to the model.
   */
  static outgoing(text) {
    const reply = /\b(replied|repl(?:y|ies)|answered|responded|wrote back|writes|wrote|a répondu|sa réponse|m'a écrit)\b/i.test(text) && /\b(builder|roofer|plumber|electrician|artisan|company|contractor|he|she|they|il|elle)\b/i.test(text);
    const greeting = /\b(bonjour|cordialement|bonne journée|bien à vous)\b/i.test(text) && text.length > 60;
    const note = "\n\n(Note from the page: this message holds the builder's reply. Call letter_writer first, with the visitor's language in its request. It gets the builder's words from the page.)";
    const quote = /total\s*(?:h\.?t|t\.?t\.?c|net)|désignation/i.test(text), clean = mask(text);
    if (quote || clean.includes(note) || !(reply && text.length > 60 || greeting)) return clean;
    App.page.state.builderMessage = clean.slice(0, 4000);  // letter_writer reads it with the open questions
    return clean + note;
  }

  /**
   * Put the page's own words on the runtime's panels.
   */
  static dress() {
    const input = document.querySelector("#ns-input");
    if (input) {
      input.placeholder = "Ask about the quote, or paste your builder's reply";
      input.setAttribute("aria-label", "Your message to the examiner");
    }
    const chat = document.querySelector("#ns-msgs");
    if (chat) new MutationObserver(() => AssistantMount.linkSources(chat)).observe(chat, {childList: true, subtree: true});
  }

  /**
   * Turn "[service-public.fr](https://…)", which the chat shows as plain text, into a link.
   * Only the official pages that Red Pen itself cites become links, never another address.
   *
   * :param chat: The chat's list of messages.
   */
  static linkSources(chat) {
    const known = new Set(Object.values(SOURCES).map((source) => source.url).filter(Boolean));
    const walk = document.createTreeWalker(chat, NodeFilter.SHOW_TEXT), found = [];
    while (walk.nextNode()) if (/\]\(https:/.test(walk.currentNode.data) && !walk.currentNode.parentElement.closest("a, pre, textarea")) found.push(walk.currentNode);
    for (const node of found) {
      const parts = node.data.split(/\[([^\][]{1,120})\]\((https:[^()\s]+)\)/);
      if (!parts.some((part, i) => i % 3 === 2 && known.has(part))) continue;
      const out = document.createDocumentFragment();
      for (let i = 0; i < parts.length; i += 3) {
        out.append(parts[i]);
        if (i + 2 >= parts.length) continue;
        if (known.has(parts[i + 2])) {
          const link = document.createElement("a");
          Object.assign(link, {href: parts[i + 2], textContent: parts[i + 1], target: "_blank", rel: "noopener"});
          out.append(link);
        } else out.append(`[${parts[i + 1]}](${parts[i + 2]})`);
      }
      node.replaceWith(out);
    }
  }

  /**
   * Show one clear button for the free model. It presses the runtime's own Connect
   * button, which sends the visitor to OpenRouter to approve a key.
   */
  static offerFreeModel() {
    const connect = document.querySelector("#ns-connect-openrouter");
    const button = document.querySelector("#connect-free");
    if (connect && button) {
      button.hidden = false;
      button.addEventListener("click", () => connect.click());
    }
  }

  /**
   * Send a question from a note on the paper to the chat, and show the chat.
   *
   * :param text: The question.
   */
  static send(text) {
    const input = document.querySelector("#ns-input");
    const button = document.querySelector("#ns-send");
    if (!input || !button) {
      return;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.querySelector("[data-ns-slot=chat]").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
    input.value = text;
    button.click();
  }

  /**
   * Tell whether the chat needs the visitor's key before it can answer. This is the same
   * test as the runtime's "API key required" badge in runtime/ui.js.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Replace the runtime's general first chat message with GREETING. "New chat" keeps the
   * first message, so the greeting stays for the whole visit.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Ask the visitor to confirm actions before they run. One of this page's actions listed
   * in DIALOGS gets this page's dialog. Anything else, such as a partner site's action,
   * gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation, each with action, origin, effect
   *   and arguments.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason, when its own check refuses the action, or when a
   *   chat form bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    // This page's dialog shows one action with its details and runs the site's own check.
    // A chat form that bundles such an action with others would skip both, so nothing
    // runs.
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    // A partner's action can have the same name as one of this page's. It gets the
    // runtime's dialog, which names the partner's origin, and this page's check never runs.
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        // A dialog would offer a button that cannot work. The runtime runs nothing
        // and gives the agent this reason as an "Error from tool" message.
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   * Focus the card while it waits, then put focus back in the chat.
   *
   * :param info: What the card shows, such as the partner's label and host and the request.
   * :return: The card's answer, unchanged: "allow", "always" or "decline". The runtime
   *   declines the call when this returns anything else.
   */
  static async consent(info) {
    // defaultConsent() adds the card at once. The card has no role, and the stylesheet
    // hides the status line while it waits, so name the card and focus its title.
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    // Answering the card removes its buttons, so focus may fall to the page body.
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Name the newest consent card after its title, for screen readers. Move focus to that
   * title when focus is in the chat or on the page body, not from the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing in the page's own form keeps focus, and their keystrokes.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    // tabIndex -1 lets the title take focus. Enter cannot activate a title, so a stray
    // Enter answers nothing.
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words from DIALOGS, the readable
   * details and the exact call. This is plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation, with action, origin, effect and
   *   arguments.
   * :return: The title, sentence, button labels, details, exact call text and the
   *   site's refusal, if any.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      // The dialog then opens the exact call, and the visitor decides.
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Give the readable details of one irreversible action, such as items, total, name,
   * email and what undoing it would cost, from the page's own read-only operations, so
   * no rule is copied here. When the operation's own check refuses the call, return
   * {refusal: reason}, and review() opens no dialog.
   *
   * :param action: The action name.
   * :param args: The action's arguments.
   * :return: Details by label, {refusal: reason}, or {} when the action has none.
   */
  static reviewDetails(action, args) {
    if (action === "erase_quote") {
      const check = App.page.checkErase(args);
      if (!check.ok) {
        return {refusal: check.reason};
      }
      return {
        "Quote": `${check.lines} lines`,
        "Total": check.total === null ? "none printed" : `€${check.total.toFixed(2)}`,
      };
    }
    return {};
  }

  /**
   * Open the confirmation dialog: a question, a plain sentence, the readable details,
   * the exact call under "Technical details", and two buttons.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms, and false otherwise.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      // Without readable details, open the exact call, so the visitor still sees it.
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   *
   * :param dialog: The dialog that just closed.
   * :param resolve: Receives true when the visitor pressed the confirm button.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or the consent card left it on the
   * page body. A chat form disables its controls when it is sent, so focus can fall to
   * the body, and the next Tab would start at the top of the page.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
