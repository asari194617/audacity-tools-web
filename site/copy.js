const copyButton = document.querySelector(".copy-button");
const commands = document.getElementById(copyButton.getAttribute("aria-controls"));
const copyStatus = document.querySelector(".copy-status");

if (navigator.clipboard?.writeText) {
  copyButton.hidden = false;
  copyButton.addEventListener("click", async () => {
    copyStatus.textContent = "";
    try {
      await navigator.clipboard.writeText(commands.textContent);
      copyStatus.textContent = copyButton.dataset.copySuccess;
    } catch {
      copyStatus.textContent = copyButton.dataset.copyError;
    }
  });
}
