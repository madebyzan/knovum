if (typeof document !== "undefined" && !document.doctype) {
  document.insertBefore(document.implementation.createDocumentType("html", "", ""), document.documentElement);
}
