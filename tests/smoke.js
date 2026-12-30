import "../app.ts";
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
    ok("#tasks [data-id=r0] .repoStatus.open .prCheck");
    ok("#tasks [data-id=r1] .repoStatus.draft");
    ok('#tasks [data-id=r0] .reviewCount[title="미해결 코드 리뷰 1건"] svg');
    if (find("#tasks [data-id=r1] .reviewCount")) throw Error("resolved badge");
    if (find("#tasks [data-id=r1] .prCheck")) throw Error("false approval");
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
    await step("r0");
    await step("r1");
    localStorage.lastt = "r";
    window.hold = true;
    find("#refresh").click();
    await wait();
    ok("#tasks [data-id=r1].active .repoStatus.draft");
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
    if (
      find(".list [data-id=stage]") ||
      !find(".list p").innerText.includes("develop")
    )
      throw Error("branch target");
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
    await step("restoreAll");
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
    await step("history");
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
    ok(".cm-deletedText");
    await step("pr");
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
    find("#results button").click();
    await new Promise((r) => setTimeout(r, 100));
    if (document.querySelectorAll(".swatch").length !== 3)
      throw Error("swatches");
    if (!find(".cm-content").textContent.includes("#123456"))
      throw Error("hidden color");
    find(".swatch").click();
    const color = find("dialog[open] [type=color]");
    color.value = "#abcdef";
    find("dialog[open] [type=range]").value = "128";
    color.dispatchEvent(new Event("input", { bubbles: true }));
    find("dialog[open] button[value=ok]").click();
    await new Promise((r) => setTimeout(r, 100));
    if (!find(".cm-content").textContent.includes("#abcdef80"))
      throw Error("color " + find(".cm-content").textContent);
    document.body.appendChild(document.createElement("output")).textContent =
      "PASS myPR restoreFile restoreAll panels shortcuts reviewTools since pendingOnly unseen copyReviews pressure process reviewRestore slowRepo finder rename unresolvedCount historyThread expandResolved reviewTime fixedSwitch treeOnly sidebarStatus sidebarChanges branchChanges font worktreeSwitch remove reply resolved copy outsideDetails mergePreview swatches colorAlpha material history nextFile split inline review thread general description table checkbox";
  } catch (e) {
    document.body.appendChild(document.createElement("output")).textContent =
      "FAILED " + e + " " + find("#toast").textContent;
  }
}, 80);
