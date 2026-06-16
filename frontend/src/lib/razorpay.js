// Small Razorpay Checkout helper — loads the SDK on demand and resolves
// once `window.Razorpay` is available.
export function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") return reject(new Error("no window"));
    if (window.Razorpay) return resolve(window.Razorpay);
    const existing = document.getElementById("razorpay-checkout-js");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Razorpay));
      existing.addEventListener("error", () => reject(new Error("Razorpay SDK load failed")));
      return;
    }
    const s = document.createElement("script");
    s.id = "razorpay-checkout-js";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(window.Razorpay);
    s.onerror = () => reject(new Error("Razorpay SDK load failed"));
    document.body.appendChild(s);
  });
}

// Opens Razorpay checkout for a certificate.
// `order`  → response from POST /payments/create-order
// `onPaid` → called with verification response after server signature check
export async function openRazorpayForCertificate({ order, brandColor = "#002FA7", onPaid, onError }) {
  try {
    const Razorpay = await loadRazorpayScript();
    return new Promise((resolve) => {
      const rzp = new Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: "Chand Web Technology",
        description: `Certificate · ${order.certificate_id}`,
        order_id: order.order_id,
        prefill: {
          name: order.student_name || "",
          email: order.student_email || "",
        },
        theme: { color: brandColor },
        modal: {
          ondismiss: () => resolve({ dismissed: true }),
        },
        handler: async (response) => {
          try {
            const out = await onPaid?.(response);
            resolve({ verified: true, ...out });
          } catch (e) {
            onError?.(e);
            resolve({ verified: false, error: e });
          }
        },
      });
      rzp.on("payment.failed", (resp) => {
        onError?.(new Error(resp?.error?.description || "Payment failed"));
      });
      rzp.open();
    });
  } catch (e) {
    onError?.(e);
    return { error: e };
  }
}
