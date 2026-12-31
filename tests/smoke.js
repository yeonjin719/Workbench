import "../app.ts";
import { EditorView, activateHover } from "@codemirror/view";
const find = (s) => document.querySelector(s);
const step = async (id) => {
  find('[data-id="' + id + '"]').click();
  await new Promise((r) => setTimeout(r, 40));
};
const ok = (s) => {
  if (!find(s)) throw Error(s);
};
setTimeout(async () => {
  try {
    const wait = () => new Promise((r) => setTimeout(r, 60));
    ok("#rootSetup[open]");
    find("#chooseRoot").click();
    await wait();
    ok("#rootSetup[open]");
    find("#defaultRoot").click();
    for (let i = 0; i < 10 && !find("#tasks .prCheck"); i++) await wait();
    ok("#tasks [data-id=r0] .repoStatus.open .prCheck");
    ok("#tasks [data-id=r1] .repoStatus.draft");
    if (!find("#tasks [data-id=r1] .repoStatus").title.includes("feature/logo"))
      throw Error("linked task PR");
    ok('#tasks [data-id=r0] .reviewCount[title="미해결 코드 리뷰 1건"] svg');
    if (find("#tasks [data-id=r1] .reviewCount")) throw Error("resolved badge");
    if (find("#tasks [data-id=r1] .prCheck")) throw Error("false approval");
    find("#filter").value = "no-such-task";
    find("#filter").dispatchEvent(new Event("input"));
    await step("resetFilter");
    ok("#tasks [data-id=r0]");
    find("#settings").click();
    ok("#preferences[open]");
    const theme = find("#codeTheme");
    const keyword = find(".codePreview .tok-keyword");
    const colors = new Set();
    for (const option of theme.options) {
      theme.value = option.value;
      theme.dispatchEvent(new Event("change"));
      if (localStorage.codeTheme !== option.value) throw Error("theme storage");
      colors.add(getComputedStyle(keyword).color);
    }
    if (colors.size !== 7) throw Error("theme colors");
    if (find("#savedRoot").textContent !== "/Users/demo/Documents/Workbench")
      throw Error("default root");
    find("#changeRoot").click();
    window.chosenRoot = "/Users/demo/개발 폴더/CurrentTasks";
    find("#chooseRoot").click();
    await wait();
    if (find("#savedRoot").textContent !== "/Users/demo/개발 폴더")
      throw Error("custom root");
    find("#preferences button:not(#changeRoot)").click();
    find("#codex").click();
    await wait();
    ok("#activity[open] .session .running");
    find("#sessions button").click();
    await wait();
    ok("#chatPanel:not([hidden]) #chatLog .answer");
    if (!find("#chatLog").textContent.includes("<b>reply</b>"))
      throw Error("unsafe chat markup");
    find("#renameChat").click();
    find("#ask textarea").value = "작업 이름";
    find("#ask [value=ok]").click();
    await wait();
    if (
      !find("#chatTabs [aria-pressed=true]").textContent.includes("작업 이름")
    )
      throw Error("rename chat");
    find("#renameChat").click();
    find("#ask textarea").value = "";
    find("#ask [value=ok]").click();
    await wait();
    if (
      !find("#chatTabs [aria-pressed=true]").textContent.includes("Test thread")
    )
      throw Error("restore chat title");
    find("#hideChat").click();
    window.done = true;
    for (let i = 0; i < 2; i++) {
      find("#codex").click();
      await wait();
      ok("#activity .done");
      find("#activity button").click();
    }
    if (find("#chatAlerts") || document.body.innerText.includes("Codex 완료 ·"))
      throw Error("unexpected in-app completion banner");
    if (window.notifications !== 1) throw Error("duplicate Codex notification");
    if (window.notificationId !== "abcdefgh")
      throw Error("session notification");
    window.clicked = { id: "folder-thread", cwd: "t", name: "폴더 대화" };
    await window.listeners["notification-click"]();
    await wait();
    ok("#nav[hidden]");
    ok('#chatTabs [data-key="folder-thread"][aria-pressed=true]');
    find("#expandChat").click();
    if (!window.chatFullscreen || find("#chatPanel").offsetWidth !== innerWidth)
      throw Error("expand");
    find("#chatList").click();
    const searchChat = find("#chatSearch");
    searchChat.value = "Test thread";
    searchChat.dispatchEvent(new Event("input"));
    find("#chatChoices button").click();
    await wait();
    if (find("#chatRepo").title !== "r") throw Error("tab worktree");
    find("#expandChat").click();
    if (window.chatFullscreen) throw Error("restore fullscreen");
    find("#hideChat").click();
    const refreshActivity = async () => {
      find("#codex").click();
      await wait();
      find("#activity button").click();
    };
    window.waiting = ["t", "r"].map((cwd, i) => ({
      id: "wait" + i,
      cwd,
      state: "waiting",
      stamp: Date.now() - 7200000,
    }));
    await refreshActivity();
    const pinned = window.pinCount;
    if (window.pins.length !== 2) throw Error("missing pins");
    await refreshActivity();
    if (window.pinCount !== pinned) throw Error("duplicate pins");
    window.listeners["waiting-click"]({ payload: "wait0" });
    await wait();
    ok('#chatTabs [data-key="wait0"][aria-pressed=true]');
    ok('#chatTabs [data-key="wait0"][data-state="waiting"]');
    ok('#waitingChats [data-id="wait0"]');
    find("#expandChat").click();
    find('#chatPanel #waitingChats [data-id="wait1"]').click();
    await wait();
    ok('#chatTabs [data-key="wait1"][aria-pressed=true]');
    find("#expandChat").click();
    window.waiting[0].state = "running";
    await refreshActivity();
    if (window.pins.length !== 1 || window.pins[0].id !== "wait1")
      throw Error("answered pin");
    window.waiting = [];
    await refreshActivity();
    ok("#waitingChats[hidden]");
    if (window.pins.length) throw Error("stale pins");
    find('#chatTabs [data-key="abcdefgh"]').click();
    await wait();
    find("#hideChat").click();
    const folderMenu = () =>
      find("#tasks .task").dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
    folderMenu();
    if (find("#removeWorktree")) throw Error("unsafe task menu");
    await step("finder");
    if (window.revealed !== "t") throw Error("finder target");
    folderMenu();
    await step("rename");
    find("#ask textarea").value = "테스트 업무";
    find("#ask button[value=ok]").click();
    await wait();
    if (!find("#tasks .task").textContent.includes("테스트 업무"))
      throw Error("alias");
    await step("t0");
    ok("#nav [data-id=changes].active");
    ok("#changeRows .fileStat .statBar");
    const shortcut = (key, shiftKey = false) =>
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key, metaKey: true, shiftKey }),
      );
    shortcut("b");
    ok("aside[hidden]");
    shortcut("k");
    ok("aside:not([hidden])");
    shortcut("b", true);
    ok("#work .list[hidden]");
    shortcut("b", true);
    const width = find("#work .list").offsetWidth;
    const grip = find("#work .divider button");
    grip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    if (find("#work .list").offsetWidth <= width) throw Error("list width");
    shortcut("1");
    await wait();
    ok("#nav [data-id=overview].active");
    shortcut("2");
    await wait();
    if (find("#work .list").offsetWidth <= width) throw Error("width lost");
    find("#work .divider button").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home" }),
    );
    if (find("#work .list").offsetWidth !== width) throw Error("width reset");
    await step("overview");
    await step("r1");
    ok("#nav [data-id=changes].active");
    if (find('.list [title="src/r.ts"]')) throw Error("foreign file");
    find('.list [title="src/r2.ts"]').click();
    await wait();
    async function dropToFiles(source) {
      const dataTransfer = new DataTransfer();
      const drag = (el, type) =>
        el.dispatchEvent(
          new DragEvent(type, {
            dataTransfer,
            bubbles: true,
            cancelable: true,
          }),
        );
      if (!source.draggable) throw Error("not draggable");
      drag(source, "dragstart");
      const target = find('#nav [data-id="files"].fileTarget');
      if (drag(target, "dragover")) throw Error("drop rejected");
      drag(target, "drop");
      drag(source, "dragend");
      await wait();
    }
    async function checkDoc(selector) {
      const editor = EditorView.findFromDOM(find(selector));
      activateHover(
        editor,
        editor.state.sliceDoc().lastIndexOf("twice") + 1,
        1,
      );
      await wait();
      const doc = find(".jsDoc");
      if (
        !doc?.textContent.includes("@param n 입력값") ||
        doc.querySelector("b")
      )
        throw Error("JSDoc hover");
    }
    await checkDoc(".cm-merge-b .cm-content");
    await dropToFiles(find('#changeRows [title="src/r2.ts"]'));
    ok('#nav [data-id="files"].active');
    ok('.tabs [title="src/r2.ts"].active');
    await checkDoc(".cm-content");
    await step("r0");
    await step("r1");
    localStorage.lastt = "r";
    window.hold = true;
    find("#refresh").click();
    await wait();
    ok("#tasks [data-id=r1].active .repoStatus.draft");
    if (!find("#prbadge").textContent.includes("작업 #126"))
      throw Error("active linked PR");
    ok("#tasks [data-id=r0] .repoStatus.open .prCheck");
    ok('.list [title="src/r2.ts"].active');
    ok("#tasks [data-id=r0] .reviewCount");
    window.stamp = "outside";
    window.hold = false;
    window.resume();
    await wait();
    ok("#tasks [data-id=r0].unseen");
    window.stamp = undefined;
    find("#base").value = "@all";
    find("#base").dispatchEvent(new Event("change"));
    await wait();
    ok('.list [title="src/r.ts"]');
    await step("r0");
    if (find("#tasks [data-id=r0].unseen")) throw Error("unseen not cleared");
    if (find('.list [title="src/r2.ts"]')) throw Error("sticky aggregate");
    const remove = async (value) => {
      find("#tasks [data-id=r1]").dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
      ok("#removeWorktree:not([hidden])");
      find("#removeWorktree").click();
      await wait();
      ok("#ask[open] .removePreview .removeWarning");
      if (
        find(".removePath").textContent !== "r2" ||
        !find(".removePreview ul").textContent.includes(
          "local.example.com-key.pem",
        ) ||
        find("#ask button.primary").textContent !== "모두 영구 삭제" ||
        find(".removePreview li:last-child").textContent !== "node_modules/" ||
        !find(".removePreview dl").textContent.includes("abcdef12")
      )
        throw Error("remove preview");
      find("#ask[open] button[value=" + value + "]").click();
      await wait();
    };
    await remove("cancel");
    if (window.removed) throw Error("remove before confirmation");
    await remove("ok");
    if (window.removed !== "r2" || find("#tasks [data-id=r1]"))
      throw Error("remove refresh");
    localStorage.tree = "0";
    window.clean = true;
    await step("changes");
    ok('.list [title="src/committed.ts"].active');
    ok(".list [data-id=branchChanges].active");
    await step("check");
    window.updated = true;
    await step("changes");
    await step("since");
    if (!find(".cm-merge-a").textContent.includes("last review"))
      throw Error("prior git blob");
    await step("since");
    ok(".cm-merge-a .cm-changedText");
    const diffGrip = find(".diffDivider");
    const leftWidth = () => find(".cm-merge-a").offsetWidth;
    const equalWidth = leftWidth();
    // Synthetic pointer events have no native capture target.
    diffGrip.setPointerCapture = () => {};
    diffGrip.dispatchEvent(new PointerEvent("pointerdown", { clientX: 500 }));
    diffGrip.dispatchEvent(new PointerEvent("pointermove", { clientX: -5000 }));
    diffGrip.dispatchEvent(new PointerEvent("lostpointercapture"));
    if (
      leftWidth() >= equalWidth ||
      leftWidth() === 0 ||
      localStorage.diffSplitPercent !== "15"
    )
      throw Error("diff drag limit");
    diffGrip.dispatchEvent(new KeyboardEvent("keydown", { key: "Home" }));
    diffGrip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    if (leftWidth() <= equalWidth) throw Error("diff resize");
    if (
      find(".list [data-id=stage]") ||
      !find(".list p").innerText.includes("develop")
    )
      throw Error("branch target");
    if (
      find("#base").selectedOptions[0].text !== "자동 · origin/develop" ||
      !find(".comparison").textContent.includes(
        "PR 대상 · origin/develop → feature",
      ) ||
      find("#base").textContent.includes("fix/search")
    )
      throw Error("automatic comparison");
    find("#base").value = "";
    find("#base").dispatchEvent(new Event("change"));
    const searchBranch = find('#ask[open] input[type="search"]');
    searchBranch.value = "no-match";
    searchBranch.dispatchEvent(new Event("input"));
    ok("#ask [value=ok]:disabled");
    searchBranch.value = "FIX/";
    searchBranch.dispatchEvent(new Event("input"));
    find("#ask [value=ok]").click();
    await wait();
    if (find("#base").value !== "origin/fix/search")
      throw Error("branch search");
    find("#base").value = "main";
    find("#base").dispatchEvent(new Event("change"));
    await wait();
    if (!find(".list p").innerText.includes("main")) throw Error("manual base");
    for (const selector of ["body", ".cm-editor"]) {
      if (getComputedStyle(find(selector)).fontSize !== "14px")
        throw Error("font " + selector);
    }
    const toggle = find(".list [data-id=branchChanges]");
    if (
      toggle.getBoundingClientRect().right >
      find(".list").getBoundingClientRect().right
    )
      throw Error("branch toggle overflow");
    ok(".changeSwitch [data-id=branchChanges][aria-pressed=true]");
    if (find(".undoFile,.undoAll")) throw Error("restore on commit");
    ok("#changeRows .tree details");
    if (find(".list [data-id=tree]")) throw Error("list mode");
    await step("localChanges");
    ok(".changeSwitch [data-id=localChanges][aria-pressed=true]");
    if (find("#changeRows .tree")) throw Error("empty worktree");
    await step("branchChanges");
    if (find("#base").value !== "main") throw Error("lost comparison base");
    await step("localChanges");
    window.clean = false;
    window.restoreFixture = true;
    await step("changes");
    find("[popovertarget=reviewMenu]").click();
    ok("#reviewMenu:popover-open");
    await step("restoreAll");
    if (find("#reviewMenu:popover-open")) throw Error("reviewMenu still open");
    const scope = () =>
      [...document.querySelectorAll(".restorePreview li code")]
        .map((c) => c.textContent)
        .join();
    if (scope() !== "src/work.ts") throw Error("unsafe default");
    find("#includeNew").click();
    find("#includeStaged").click();
    if (scope() !== "src/staged.ts,src/work.ts,src/new.ts")
      throw Error("restore list");
    find("#ask [value=cancel]").click();
    await wait();
    if (window.restore) throw Error("early restore");
    await step("u1");
    if (scope() !== "src/work.ts" || find("#includeStaged"))
      throw Error("single scope");
    find("#ask [value=ok]").click();
    await wait();
    if (
      window.restore?.file !== "src/work.ts" ||
      window.restore.changes.length !== 1 ||
      window.restore.staged
    )
      throw Error("single request");
    await step("restoreAll");
    find("#includeStaged").click();
    find("#includeNew").click();
    find("#ask [value=ok]").click();
    await wait();
    if (
      window.restore.dir !== "r" ||
      window.restore.file !== "" ||
      !window.restore.staged ||
      !window.restore.untracked
    )
      throw Error("bulk request");
    window.restoreFixture = false;
    await step("changes");
    find('.list [title="src/r.ts"]').click();
    await wait();
    ok('.list [title="src/r.ts"].active');
    await step("branchChanges");
    ok('.list [title="src/committed.ts"]');
    await step("localChanges");
    ok('.list [title="src/r.ts"]');
    ok('#changeRows .tree details [title="src/r.ts"].active');
    await step("check");
    await step("changes");
    ok('[data-id=check][title="검토 취소"]');
    await step("pendingOnly");
    if (find('.list [title="src/r.ts"]')) throw Error("checked visible");
    await step("pendingOnly");
    find('.list [title="src/r.ts"]').click();
    await wait();
    window.stamp = "v2";
    await step("changes");
    ok(".recheck");
    await step("since");
    if (
      !find(".cm-merge-a").textContent.includes("업무") ||
      !find(".cm-merge-b").textContent.includes("revised code")
    )
      throw Error("since");
    await step("since");
    if (!find(".cm-merge-a").textContent.includes("old"))
      throw Error("full diff");
    await step("note");
    find("#ask textarea").value = "todo";
    find("#ask button[value=ok]").click();
    await wait();
    ok(".reviewTools [data-id=clearNotes]");
    if (find(".reviewTools").scrollWidth > find(".reviewTools").clientWidth)
      throw Error("review tools");
    if (!localStorage["notes:t"].includes("todo")) throw Error("note");
    ok("#changeRows .statTotal .delta");
    await step("history");
    ok("#commits .gitGraph circle");
    await dropToFiles(find("#paths button.active"));
    ok('#nav [data-id="history"].active');
    if (!find("#toast").textContent.includes("찾을 수 없는 파일"))
      throw Error("missing file drop");
    ok('.diffDivider[aria-valuenow="55"]');
    find(".diffDivider").dispatchEvent(new MouseEvent("dblclick"));
    if (Math.abs(leftWidth() - find(".cm-merge-b").offsetWidth) > 1)
      throw Error("diff reset");
    if (find(".gitGraph").querySelectorAll("path").length !== 2)
      throw Error("merge lanes");
    ok("#totals .statBar");
    ok("#paths .tree details details[open] button.active");
    find('#paths [data-id="1"]').closest("details").open = false;
    ok(".cm-merge-a .cm-changedText");
    await step("next");
    ok('#paths details[open] > [data-id="1"].active');
    find("#pathFilter").value = "foo";
    find("#pathFilter").dispatchEvent(new Event("input"));
    await wait();
    ok('#paths .tree details [data-id="0"].active');
    if (find('#paths [data-id="1"]')) throw Error("tree filter");
    await step("layout");
    if (find(".diffDivider")) throw Error("inline divider");
    ok(".cm-deletedText");
    find("#pathFilter").value = "";
    find("#pathFilter").dispatchEvent(new Event("input"));
    await wait();
    find('#paths [data-id="2"]').click();
    await wait();
    ok(".imagePair figure+figure img");
    find('#paths [data-id="3"]').click();
    await wait();
    find('[data-id="previewOnly"]').click();
    const pair = [...document.querySelectorAll(".previewPane img")];
    await Promise.all(pair.map((img) => img.decode()));
    if (pair.map((img) => img.naturalWidth).join() !== "12,24")
      throw Error("SVG diff");
    find('[data-id="previewCode"]').click();
    ok(".previewPane[hidden]");
    find('#paths [data-id="4"]').click();
    await wait();
    find('[data-id="previewOnly"]').click();
    ok(".documents article + article");
    if (!find(".documents").textContent.includes("변경 후"))
      throw Error("markdown diff");
    await step("pr");
    await step("prFiles");
    ok(".prStats .row .statBar");
    find('#prTabs [data-id="open"]').click();
    await wait();
    ok("#threads button");
    shortcut("b", true);
    ok(".inbox[hidden]");
    shortcut("b", true);
    ok(".inbox:not([hidden])");
    ok(".hunk .added");
    ok(".message strong");
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.brief = text;
        },
      },
    });
    await step("copyReviews");
    if (
      !window.brief.includes("src/test.ts:42") ||
      !window.brief.includes("@reviewer") ||
      window.brief.includes("수정 반영했습니다")
    )
      throw Error("brief");
    const checkTime = (selector, expected) => {
      if (find(selector)?.textContent !== expected)
        throw Error("KST " + selector + " " + find(selector)?.textContent);
    };
    checkTime(".vote time", "12-30 01:07");
    checkTime("#threads time", "12-30 00:05");
    checkTime("#detail .message time", "2026-12-30 00:05");
    find("#detail .reviewToChat").click();
    await wait();
    const reviewDraft = find("#chatDraft textarea");
    ok("#chatPanel:not([hidden]) #chatDraft:not([hidden])");
    if (
      !reviewDraft.value.includes("src/test.ts:42") ||
      !reviewDraft.value.includes("+new") ||
      reviewDraft.value.includes("수정 반영했습니다")
    )
      throw Error("one review draft");
    find("#clearDraft").click();
    find("#hideChat").click();
    const reply = find(".reply textarea");
    reply.value = "mock reply";
    reply.dispatchEvent(new Event("input"));
    find(".reply button").click();
    ok("#ask[open]");
    if (window.reply) throw Error("early send");
    find("#ask button[value=ok]").click();
    await wait();
    if (
      window.reply?.id !== "thread-false" ||
      !find("#detail").textContent.includes("mock reply")
    )
      throw Error("reply");
    checkTime(
      '#detail time[datetime="2026-12-30T09:42:00Z"]',
      "2026-12-30 18:42",
    );
    if (find("#tasks .reviewCount").textContent !== "1")
      throw Error("counted replies");
    await step("all");
    ok('#threads [data-id="0"] .threadStatus.pending');
    const resolved = '#threads [data-id="1"]';
    ok(resolved + " .threadStatus.resolved svg");
    const pendingToggle = find(".pickPending");
    pendingToggle.click();
    ok('#threads input[value="0"]:checked');
    ok('#threads input[value="1"]:not(:checked)');
    find('#threads input[value="1"]').click();
    pendingToggle.click();
    ok('#threads input[value="0"]:not(:checked)');
    ok('#threads input[value="1"]:checked');
    find('#threads input[value="0"]').click();
    if (!pendingToggle.checked) throw Error("pending selection sync");
    find(".pickedReviews").click();
    await wait();
    if (
      !reviewDraft.value.includes("선택한 리뷰 2건") ||
      !reviewDraft.value.includes("수정 반영했습니다")
    )
      throw Error("review batch");
    find("#clearDraft").click();
    find("#hideChat").click();
    const reviewTransfer = new DataTransfer();
    const dragRow = find(resolved);
    dragRow.dispatchEvent(
      new DragEvent("dragstart", {
        dataTransfer: reviewTransfer,
        bubbles: true,
      }),
    );
    await wait();
    ok("#chatPanel.reviewTarget:not([hidden])");
    find("#chatPanel").dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: reviewTransfer,
        bubbles: true,
        cancelable: true,
      }),
    );
    dragRow.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
    if (
      !reviewDraft.value.includes("선택한 리뷰 2건") ||
      !reviewDraft.value.includes("mock reply") ||
      window.chatStart
    )
      throw Error("review drag");
    find("#clearDraft").click();
    find("#hideChat").click();
    find(resolved).click();
    ok("#detail .path .resolved");
    if (!find("#detail .path").textContent.includes("해결됨"))
      throw Error("resolved");
    find('#prTabs [data-id="open"]').click();
    ok("#detail .path .pending");
    const group = "#threads .resolvedGroup";
    ok(group + ":not([open])");
    find(group + " summary").click();
    ok(group + "[open]");
    find(resolved).click();
    ok("#detail .path .resolved");
    if (!find("#detail").textContent.includes("수정 반영했습니다"))
      throw Error("resolved reply");
    await wait();
    find(group + " summary").click();
    await wait();
    ok("#detail .path .pending");
    find("#reviewSearch").value = "수정 반영";
    find("#reviewSearch").dispatchEvent(new Event("input"));
    find(".pickPending").click();
    if (!find(".pickedReviews").textContent.includes("선택 1건"))
      throw Error("filtered pending");
    ok('#threads input[value="1"]:not(:checked)');
    ok(group + "[open] .active");
    ok("#detail .path .resolved");

    await step("general");
    checkTime(".message time", "2026-12-30 01:07");
    ok(".message strong");
    const historyThread = find(".historyThread");
    ok(".historyThread summary .resolved");
    if (!historyThread.textContent.includes("수정 반영했습니다"))
      throw Error("missing reply preview");
    historyThread.querySelector("summary").click();
    await wait();
    ok(".historyThread[open] .hunk .added");
    if (historyThread.querySelectorAll(".message").length !== 2)
      throw Error("review history thread");
    historyThread.querySelector("summary").click();
    ok(".historyThread:not([open])");
    await step("body");
    ok(".description h2");
    ok(".description table");
    if (!find(".description").textContent.includes("☑"))
      throw Error("checkbox");
    find("#mine").click();
    await new Promise((r) => setTimeout(r, 50));
    ok("#mineRows .approved");
    await step("copy0");
    if (!window.copied) throw Error("copy");
    await step("detail0");
    ok("#mineDetail .description h2");
    if (find("#mineDetail .description h2").textContent !== "Hello")
      throw Error("wrong PR");
    await step("back");
    find("#myPRs header button[data-id=close]").click();
    window.conflict = "preview";
    find("[popovertarget=gitMenu]").click();
    ok("#gitMenu:popover-open");
    await step("develop");
    if (find("#gitMenu:popover-open")) throw Error("gitMenu still open");
    ok("#conflicts[open] .conflictMarker");
    if (find('#conflicts [data-id="abort"]')) throw Error("preview abort");
    find('#conflicts [data-id="path1"]').click();
    await wait();
    if (!find("#conflicts").textContent.includes("파일 없음"))
      throw Error("deleted side");
    find('#conflicts [data-id="prompt"]').click();
    await wait();
    if (!window.brief.includes("src/b.ts") || !window.brief.includes("feature"))
      throw Error("conflict copy");
    find('#conflicts [data-id="dismiss"]').click();
    await wait();
    window.conflict = "active";
    await step("develop");
    ok('#conflicts[open] [data-id="abort"]');
    find('#conflicts [data-id="abort"]').click();
    find("#ask button[value=cancel]").click();
    await wait();
    if (window.aborted) throw Error("abort too early");
    find('#conflicts [data-id="abort"]').click();
    find("#ask button[value=ok]").click();
    await wait();
    if (!window.aborted || find("#conflicts[open]")) throw Error("abort");
    window.conflict = false;
    await step("develop");
    ok("#ask .mergePreview dl");
    for (const label of [
      "origin/feature",
      "원격과 동일",
      "로컬에만 병합",
      "병합할 커밋 2개",
      "src/list.ts",
    ])
      if (!find("#ask").textContent.includes(label)) throw Error(label);
    ok("#ask #includePush:not(:checked)");
    find("#includePush").click();
    ok("#ask .pushSummary:not([hidden])");
    if (!find("#ask .pushSummary").textContent.includes("커밋 3개"))
      throw Error("push total");
    find("#ask button[value=cancel]").click();
    await wait();
    if (window.developAction) throw Error("push after cancel");
    await step("develop");
    ok("#ask #includePush:not(:checked)");
    find("#includePush").click();
    find("#ask button[value=ok]").click();
    await wait();
    if (window.developAction?.push !== "yes") throw Error("push option");
    await step("developPush");
    if (
      !find("#ask").textContent.includes("Merge feature") ||
      find("#includePush")
    )
      throw Error("standalone push");
    find("#ask button[value=ok]").click();
    await wait();
    if (window.developAction?.action !== "pushDevelop")
      throw Error("standalone action");
    await step("overview");
    const accept = async () => {
      find("#ask button[value=ok]").click();
      await wait();
    };
    window.pressure = 2;
    await step("npm0");
    await accept();
    await accept();
    if (window.starts || !find("#shells").textContent.includes("메모리 회복"))
      throw Error("pressure wait");
    await step("process");
    await step("cancel1");
    window.pressure = 1;
    await step("dev0");
    await accept();
    await step("dev0");
    await accept();
    await step("process");
    if (!find(".processGroup").textContent.includes("4 MB *:3010"))
      throw Error("rss");
    await step("devStop1");
    await accept();
    if (window.stopped.join() !== "1,2") throw Error("stop");
    window.pressure = 4;
    await step("npm0");
    await accept();
    await accept();
    if (window.starts.length !== 2) throw Error("critical pressure");
    window.pressure = 1;
    await new Promise((resolve) => setTimeout(resolve, 4200));
    if (window.starts.join() !== "dev,dev,ci")
      throw Error("resume " + window.starts);
    await step("files");
    shortcut("b", true);
    ok("#work .list[hidden]");
    shortcut("p");
    ok("#work .list:not([hidden])");
    if (document.activeElement !== find("#find")) throw Error("file search");
    ok('img[src="icons/css.svg"]');
    ok('img[src="icons/folder-src.svg"]');
    const search = find("#find");
    search.value = "image.gif";
    search.dispatchEvent(new Event("input"));
    find("#results button span").dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
    );
    await step("finder");
    if (!window.revealed.endsWith("/src/테스트 image.GIF"))
      throw Error("finder file target");
    find("#results button").click();
    await wait();
    await find(".editor .imagePair img").decode();
    if (find(".tabs [data-id=save]") || find(".editor .cm-editor"))
      throw Error("editable image");
    search.value = "";
    search.dispatchEvent(new Event("input"));
    Array.from(document.querySelectorAll("#results button"))
      .find((b) => b.textContent.includes("zz-preview.svg"))
      .click();
    await wait();
    ok('[data-id="previewSplit"].active');
    await find(".previewPane img").decode();
    const svgEditor = EditorView.findFromDOM(find(".cm-content"));
    const codeBox = svgEditor.dom.getBoundingClientRect();
    const previewBox = find(".previewPane").getBoundingClientRect();
    if (
      !codeBox.width ||
      !previewBox.width ||
      codeBox.right > previewBox.left + 1
    )
      throw Error("SVG split layout");
    const originalSvg = svgEditor.state.sliceDoc();
    const widthAt = originalSvg.indexOf("48");
    svgEditor.dispatch({
      changes: { from: widthAt, to: widthAt + 2, insert: "72" },
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await find(".previewPane img").decode();
    if (find(".previewPane img").naturalWidth !== 72) throw Error("live SVG");
    find('[data-id="previewOnly"]').click();
    if (svgEditor.dom.offsetWidth || find("#svgPreview[open]"))
      throw Error(
        "inline SVG " +
          [
            svgEditor.dom.offsetWidth,
            svgEditor.dom.hidden,
            svgEditor.dom.parentElement.className,
            find(".previewTools .active").dataset.id,
            !!find("#svgPreview[open]"),
          ],
      );
    find(".previewTools button:last-child").click();
    ok(".previewPane.light");
    find('[data-id="previewCode"]').click();
    if (
      !svgEditor.dom.offsetWidth ||
      !svgEditor.state.sliceDoc().includes("72")
    )
      throw Error("SVG edit lost");
    svgEditor.dispatch({
      changes: { from: 0, to: svgEditor.state.doc.length, insert: originalSvg },
    });
    Array.from(document.querySelectorAll("#results button"))
      .find((b) => b.textContent.includes("zz-readme.MD"))
      .click();
    await wait();
    ok(".documents .md h1");
    ok(".documents table td");
    ok(".editor .cm-editor[hidden]");
    if (
      find(".documents script") ||
      !find(".documents").textContent.includes("☑")
    )
      throw Error("markdown rendering");
    find('[data-id="previewSplit"]').click();
    const mdEditor = EditorView.findFromDOM(find(".cm-content"));
    mdEditor.dispatch({ changes: { from: 2, insert: "새 " } });
    await new Promise((r) => setTimeout(r, 200));
    if (find(".documents h1").textContent !== "새 문서")
      throw Error("markdown update");
    find('[data-id="previewCode"]').click();
    ok(".documents[hidden]");
    mdEditor.dispatch({ changes: { from: 2, to: 4 } });
    find("#results button").click();
    await new Promise((r) => setTimeout(r, 100));
    if (document.querySelectorAll(".swatch").length !== 3)
      throw Error("swatches");
    if (!find(".cm-content").textContent.includes("#123456"))
      throw Error("hidden color");
    const editor = EditorView.findFromDOM(find(".cm-content"));
    const menuAtStart = () => {
      const rect = editor.coordsAtPos(1);
      find(".cm-content").dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: rect.left,
          clientY: rect.top + 5,
        }),
      );
    };
    menuAtStart();
    await step("blame");
    if (!find("#ask[open]").textContent.includes("Test Author"))
      throw Error("blame");
    find("#ask button[value=cancel]").click();
    editor.dispatch({ selection: { anchor: 0, head: 10 } });
    menuAtStart();
    await step("requestEdit");
    find("#ask textarea").value = "색상 변경";
    find("#ask button[value=ok]").click();
    await wait();
    if (
      !window.brief.includes("style.css:1-1") ||
      !window.brief.includes("색상 변경")
    )
      throw Error("edit request");
    editor.dispatch({ selection: { anchor: 0, head: 10 } });
    menuAtStart();
    await step("draftEdit");
    if (!find("#chatDraft textarea").value.includes("style.css:1-1"))
      throw Error("code context");
    find("#resumeChat").click();
    await wait();
    if (
      window.chatStart?.conversation !== "abcdefgh" ||
      window.chatStart.job !== "codex"
    )
      throw Error("resume");
    ok("#chatLive:not([hidden]) .xterm");
    find("#pasteDraft").click();
    await wait();
    if (
      !window.chatText?.includes("style.css:1-1") ||
      !window.chatText.endsWith("\x1b[201~")
    )
      throw Error("draft paste");
    find("#newChat").click();
    await wait();
    if (window.chatStart.conversation !== "") throw Error("new chat");
    const message = find("#chatDraft textarea");
    if (document.activeElement !== message || !message.offsetHeight)
      throw Error("chat focus");
    message.value = "세션별 초안";
    message.dispatchEvent(new Event("input"));
    const liveTabs = document.querySelectorAll('#chatTabs [data-key^="live:"]');
    if (liveTabs.length < 2) throw Error("missing live tabs");
    if (
      +find("#chatList").textContent !==
      document.querySelectorAll(".chatTab").length
    )
      throw Error("tab count");
    const tabBar = find("#chatTabs").getBoundingClientRect();
    for (const button of [...liveTabs].slice(-2)) {
      const box = button.parentElement.getBoundingClientRect();
      if (box.left < tabBar.left - 1 || box.right > tabBar.right + 1)
        throw Error("clipped session tab");
    }
    find("#prevChat").click();
    await wait();
    if (message.value) throw Error("previous session");
    find("#nextChat").click();
    await wait();
    if (message.value !== "세션별 초안") throw Error("next session");
    find("#chatList").click();
    ok("#chatChoices [aria-current=true]");
    find("#closePicker").click();
    find('#chatTabs [data-key^="live:"]').click();
    await wait();
    if (message.value) throw Error("draft leak");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", ctrlKey: true }),
    );
    await wait();
    if (message.value !== "세션별 초안") throw Error("cycle tabs");
    const activeLive = find("#chatTabs [aria-pressed=true]").dataset.key;
    const activeProcess = window.chatStart.id;
    find("#chatTabs [aria-pressed=true] + button").click();
    await wait();
    if (
      [...document.querySelectorAll("#chatTabs [data-key]")].some(
        (b) => b.dataset.key === activeLive,
      )
    )
      throw Error("live tab still visible");
    find("#chatList").click();
    await wait();
    const background = [...document.querySelectorAll("#chatChoices h4")].find(
      (h) => h.textContent === "백그라운드 세션",
    );
    background.nextElementSibling.click();
    await wait();
    if (
      find("#chatTabs [aria-pressed=true]").dataset.key !== activeLive ||
      window.chatStart.id !== activeProcess ||
      message.value !== "세션별 초안"
    )
      throw Error("restore live tab");
    find("#codex").click();
    await wait();
    find("#activity button").click();
    await wait();
    window.clicked = { id: "abcdefgh", cwd: "r", name: "Test thread" };
    await window.listeners["notification-click"]();
    await wait();
    if (
      message.value ||
      find("#chatTabs [aria-pressed=true]").dataset.key !==
        liveTabs[0].dataset.key
    )
      throw Error("resume notification");
    window.clicked = { id: "new-thread", cwd: "r", name: "새 대화" };
    await window.listeners["notification-click"]();
    await wait();
    if (message.value !== "세션별 초안") throw Error("lost draft");
    const cliOutput = async (value) => {
      window.listeners.output({
        payload: [
          window.chatStart.id,
          Array.from(new TextEncoder().encode(value)),
        ],
      });
      await wait();
      await refreshActivity();
    };
    await cliOutput(
      "\r\nYes, proceed\r\nPress enter to confirm or esc to cancel",
    );
    if (!window.pins.some((p) => p.id === "live:" + window.chatStart.id))
      throw Error("CLI approval pin");
    await cliOutput("\x1b[2J\x1b[HWorking");
    if (window.pins.length) throw Error("CLI pin not cleared");
    const enter = (opts = {}) =>
      message.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          cancelable: true,
          ...opts,
        }),
      );
    window.chatText = "";
    message.value = "한글 입력\n확인해줘";
    message.dispatchEvent(new Event("input"));
    if (
      !enter({ isComposing: true }) ||
      !enter({ keyCode: 229 }) ||
      !enter({ shiftKey: true }) ||
      window.chatText
    )
      throw Error("IME early send");
    enter();
    await wait();
    if (
      window.chatText !== "\x1b[200~한글 입력\r확인해줘\x1b[201~\r" ||
      message.value ||
      !message.offsetHeight
    )
      throw Error("Korean chat submit");
    async function waitForAttachments(count) {
      const channel = new MessageChannel();
      for (let n = 0; n < 1000; n++) {
        if (document.querySelectorAll("#chatAttachments > *").length === count)
          return;
        await new Promise((resolve) => {
          channel.port1.onmessage = resolve;
          channel.port2.postMessage(null);
        });
      }
      throw Error(
        "expected " +
          count +
          " attachments, got " +
          document.querySelectorAll("#chatAttachments > *").length +
          " busy " +
          find("#attachFiles").disabled,
      );
    }
    const transfer = new DataTransfer();
    const gif = Uint8Array.from(
      atob("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="),
      (c) => c.charCodeAt(0),
    );
    transfer.items.add(new File([gif], "테스트.gif", { type: "image/gif" }));
    message.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
    await waitForAttachments(1);
    message.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: transfer,
        bubbles: true,
        cancelable: true,
      }),
    );
    await waitForAttachments(2);
    const picker = find("#chatFiles");
    if (picker.accept) throw Error("restricted file picker");
    transfer.items.add(
      new File(["%PDF"], "작업 문서.pdf", { type: "application/pdf" }),
    );
    transfer.items.add(new File(["const x = 1"], "example.ts"));
    const svgSource =
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="16"/>';
    transfer.items.add(new File([svgSource], "로고.SVG"));
    picker.files = transfer.files;
    picker.dispatchEvent(new Event("change"));
    await waitForAttachments(6);
    await find(".svgAttachment img").decode();
    find(".svgAttachment button").click();
    ok('#svgPreview[open] img[src^="data:image/svg+xml;base64,"]');
    find("#svgPreview header button:last-child").click();
    if (find("#chatAttachments span").textContent !== "작업 문서.pdf")
      throw Error("document preview");
    find("#chatAttachments button").click();
    message.value = "이미지 확인";
    message.dispatchEvent(new Event("input"));
    enter();
    await wait();
    if (
      window.attachmentsSent?.attachments.length !== 5 ||
      window.attachmentsSent.attachments[4][0] !== "로고.SVG" ||
      atob(window.attachmentsSent.attachments[4][1].split(",")[1]) !==
        svgSource ||
      window.attachmentsSent.attachments[2][0] !== "작업 문서.pdf" ||
      window.attachmentsSent.attachments[2][1] !==
        "data:application/pdf;base64,JVBERg==" ||
      window.attachmentsSent.attachments[3][0] !== "example.ts" ||
      !window.attachmentsSent.text.includes("이미지 확인") ||
      find("#chatAttachments button")
    )
      throw Error("images, files and text");
    const doc = new DataTransfer();
    doc.items.add(new File(["hello"], "note.txt", { type: "text/plain" }));
    message.dispatchEvent(
      new DragEvent("drop", {
        dataTransfer: doc,
        bubbles: true,
        cancelable: true,
      }),
    );
    await waitForAttachments(1);
    ok("#chatAttachments span");
    find("#pasteDraft").click();
    await wait();
    if (
      window.attachmentsSent.attachments[0][0] !== "note.txt" ||
      window.attachmentsSent.text !== ""
    )
      throw Error("file-only paste");
    window.listeners.ended({ payload: [window.chatStart.id, 0] });
    await wait();
    if (find("#resumeChat").textContent !== "탭 닫기") throw Error("chat end");
    find("#resumeChat").click();
    await wait();
    shortcut("j", true);
    ok("#chatPanel[hidden]");
    find(".swatch").click();
    const color = find("dialog[open] [type=color]");
    color.value = "#abcdef";
    find("dialog[open] [type=range]").value = "128";
    color.dispatchEvent(new Event("input", { bubbles: true }));
    find("dialog[open] button[value=ok]").click();
    await new Promise((r) => setTimeout(r, 100));
    if (!find(".cm-content").textContent.includes("#abcdef80"))
      throw Error("color " + find(".cm-content").textContent);
    shortcut("s");
    await wait();
    find("#createTask").click();
    find("#ask textarea").value = "새 업무";
    find("#ask [value=ok]").click();
    await wait();
    ok("#nav[hidden]");
    ok("#chatPanel:not([hidden])");
    if (find("#chatTabs [aria-pressed=true]")) throw Error("stale selection");
    find("#newChat").click();
    await wait();
    if (window.chatStart.dir !== "tasks/새 업무") throw Error("folder cwd");
    const folderChatId = window.chatStart.id;
    await step("folder1");
    ok("#nav[hidden]");
    ok('#chatTabs [data-key="wait0"][aria-pressed=true]');
    find("#resumeChat").click();
    await wait();
    if (
      window.chatStart.dir !== "t" ||
      window.chatStart.conversation !== "wait0"
    )
      throw Error("folder resume");
    await step("r0");
    ok("#nav:not([hidden]) [data-id=changes].active");
    await step("t0");
    ok("#chatLive:not([hidden]) .xterm");
    find("#refresh").click();
    await wait();
    if (window.folderGit || find("#chatRepo").title !== "tasks/새 업무")
      throw Error("folder refresh");
    folderMenu();
    await step("removeTask");
    if (find("#ask[open]") || !find("#toast").textContent.includes("/exit"))
      throw Error("active folder removed");
    window.listeners.ended({ payload: [folderChatId, 0] });
    window.withTree = true;
    folderMenu();
    await step("removeTask");
    ok("#ask[open] .removeWarning");
    if (!find("#ask").textContent.includes(".env"))
      throw Error("ignored files missing");
    find("#ask [value=cancel]").click();
    await wait();
    if (window.removedTask) throw Error("folder cancellation");
    window.withTree = false;
    window.onlyNewTask = true;
    folderMenu();
    await step("removeTask");
    if (find("#ask .primary").textContent !== "휴지통으로 이동")
      throw Error("folder trash");
    find("#ask [value=ok]").click();
    await wait();
    if (
      window.removedTask !== "tasks/새 업무" ||
      find("#tasks .task") ||
      !find("#newChat").disabled
    )
      throw Error("last task removal");
    ok("#firstTask");
    if (getComputedStyle(find("#top")).display !== "none")
      throw Error("empty toolbar");
    find("#taskLocation").click();
    ok("#preferences[open]");
    find("#preferences").close();
    find("#firstTask").click();
    ok("#ask[open]");
    find("#ask textarea").value = "첫 작업";
    find("#ask [value=ok]").click();
    await wait();
    if (find("#firstTask") || getComputedStyle(find("#top")).display === "none")
      throw Error("workspace not restored");
    ok("#tasks .task");
    document.body.appendChild(document.createElement("output")).textContent =
      "PASS myPR emptyWorkspace rootSetup waitingAlerts taskRemoval folderChat pickPending reviewDraft reviewDrag attachments renameChat codexChat conflictPreview conflictAbort graph stats image blame editRequest codex restoreFile restoreAll panels shortcuts reviewTools since pendingOnly unseen copyReviews pressure process reviewRestore slowRepo finder rename unresolvedCount historyThread expandResolved reviewTime fixedSwitch treeOnly sidebarStatus sidebarChanges branchChanges font worktreeSwitch remove reply resolved copy outsideDetails mergePreview swatches colorAlpha material history nextFile split inline review thread general description table checkbox";
  } catch (e) {
    document.body.appendChild(document.createElement("output")).textContent =
      "FAILED " + e + " " + find("#toast").textContent;
  }
}, 80);
