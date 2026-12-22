export const SKU = "papyrus_tokens_100";
export const APP = "com.papyrus.quizclash.galaxy";
export function validPurchaseId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{10,256}$/.test(id);
}

// Seller Portal supplies the displayed price. Entitlement is fixed by SKU.
// Never accept identity, mode, item, price or a credit amount from the device.
export function settlement(receipt, { owner, alias, mode, purchaseId }) {
  if (!validPurchaseId(purchaseId) || !owner || !alias ||
      !["TEST","PRODUCTION"].includes(mode) ||
      !receipt || receipt.mode !== mode || receipt.packageName !== APP ||
      receipt.itemId !== SKU || receipt.itemType !== "Item" ||
      receipt.obfuscatedAccountId !== alias ||
      typeof receipt.paymentId !== "string" || !receipt.paymentId.trim() || receipt.paymentId.length > 256 ||
      !["success","cancel"].includes(receipt.status) ||
      (receipt.status === "success" && !["Y","N"].includes(receipt.consumeYN)) ||
      (receipt.status === "success" && mode === "PRODUCTION" &&
        (!Number.isFinite(Number(receipt.paymentAmount)) || Number(receipt.paymentAmount) <= 0))) {
    throw Error("invalid_receipt");
  }
  return {
    p_owner: owner, p_alias: alias, p_purchase: purchaseId, p_payment: receipt.paymentId,
    p_test: mode === "TEST", p_cancel: receipt.status === "cancel", p_consumed: receipt.consumeYN === "Y",
  };
}
