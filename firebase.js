// Firebase Admin: sends push notifications (FCM) from the server.
//
// Needs the service-account key (a SECRET, git-ignored):
//   Firebase console → Project settings → Service accounts → Generate new private key
//   → save it as server/firebase-service-account.json
// or set FIREBASE_SERVICE_ACCOUNT to the file's path.
// Without it the server still runs; pushes are skipped with a warning.
const path = require("path");
const { initializeApp, cert } = require("firebase-admin/app");
const { getMessaging } = require("firebase-admin/messaging");

const keyPath =
  process.env.FIREBASE_SERVICE_ACCOUNT ||
  path.join(__dirname, "firebase-service-account.json");

let messaging = null;
try {
  initializeApp({ credential: cert(require(keyPath)) });
  messaging = getMessaging();
  console.log("Firebase Admin ready (push notifications on)");
} catch (e) {
  const reason = e.code === "MODULE_NOT_FOUND" ? "file not found" : e.message;
  console.warn(`Push notifications OFF: cannot load ${keyPath} (${reason})`);
}

// Same values as lib/services/notification_service.dart in the app.
const NEW_PRODUCTS_TOPIC = "new-products";
const NEW_PRODUCTS_CHANNEL = "new_products";

// Tells every subscribed customer about a new product.
// Never throws: a failed push must not fail the request that saved the product.
async function notifyNewProduct(product) {
  if (!messaging) return;
  try {
    const image = product.images && product.images[0];
    const id = await messaging.send({
      topic: NEW_PRODUCTS_TOPIC,
      notification: {
        title: "New product!",
        body: `${product.name} is now available.`,
        ...(image && { imageUrl: image }),
      },
      android: {
        priority: "high",
        notification: { channelId: NEW_PRODUCTS_CHANNEL },
      },
      data: { productId: product._id.toString() }, // app opens this product
    });
    console.log(`Push sent for "${product.name}" (${id})`);
  } catch (e) {
    console.error("Push failed:", e.message);
  }
}

module.exports = { notifyNewProduct };
