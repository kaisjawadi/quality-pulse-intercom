"use strict";

function showNotification(message, type = "success") {
  const existing = document.getElementById("pp-notification");
  if (existing) existing.remove();
  const notification = document.createElement("div");
  notification.id = "pp-notification";
  notification.className = `notification ${type}`;
  notification.textContent = message;
  notification.setAttribute("role", "alert");
  document.body.appendChild(notification);
  setTimeout(() => {
    notification.classList.add("fade-out");
    setTimeout(() => {
      if (notification.parentNode) notification.parentNode.removeChild(notification);
    }, 300);
  }, 3e3);
}

globalThis.showNotification = showNotification;
