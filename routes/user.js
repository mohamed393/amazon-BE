const express = require("express");
const userRouter = express.Router();
const auth = require("../middlewares/auth");
const Order = require("../models/order");
const { Product } = require("../models/product");
const User = require("../models/user");

userRouter.post("/api/add-to-cart", auth, async (req, res) => {
  try {
    const { id } = req.body;
    const product = await Product.findById(id);
    if (!product) {
      return res.status(404).json({ msg: "Product not found." });
    }
    let user = await User.findById(req.user);

    // Already in the cart → +1, otherwise add it with quantity 1.
    const item = user.cart.find((i) => i.product._id.equals(product._id));
    if (item) {
      item.quantity += 1;
    } else {
      user.cart.push({ product, quantity: 1 });
    }
    user = await user.save();
    res.json(user);
  } catch (e) {
    if (e.name === "CastError") {
      return res.status(400).json({ msg: "Invalid product id." });
    }
    res.status(500).json({ error: e.message });
  }
});

userRouter.delete("/api/remove-from-cart/:id", auth, async (req, res) => {
  try {
    const { id } = req.params;
    let user = await User.findById(req.user);

    // Match by the id in the cart, so it still works if the product
    // was deleted from the shop after being added.
    const index = user.cart.findIndex((i) => i.product._id.equals(id));
    if (index === -1) {
      return res.status(404).json({ msg: "Product is not in your cart." });
    }
    // Quantity 1 → remove the line, otherwise −1.
    if (user.cart[index].quantity <= 1) {
      user.cart.splice(index, 1);
    } else {
      user.cart[index].quantity -= 1;
    }
    user = await user.save();
    res.json(user);
  } catch (e) {
    if (e.name === "CastError" || e.name === "BSONError") {
      return res.status(400).json({ msg: "Invalid product id." });
    }
    res.status(500).json({ error: e.message });
  }
});

// save user address
userRouter.post("/api/save-user-address", auth, async (req, res) => {
  try {
    const { address } = req.body;
    if (typeof address !== "string" || !address.trim()) {
      return res.status(400).json({ msg: "Address is required." });
    }
    let user = await User.findById(req.user);
    user.address = address;
    user = await user.save();
    res.json(user);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * Checks that every cart item still exists and has enough stock.
 * Returns { products } (fresh products from the DB) when all is fine,
 * or { status, msg } for the first problem found.
 * Used by /api/check-stock (before payment) and /api/order.
 */
async function checkCartStock(cart) {
  if (!Array.isArray(cart) || cart.length === 0) {
    return { status: 400, msg: "Your cart is empty." };
  }
  const products = [];
  for (const item of cart) {
    const product = await Product.findById(item.product?._id);
    if (!product) {
      const name = item.product?.name ?? "A product";
      return { status: 404, msg: `${name} is no longer available.` };
    }
    if (product.quantity < item.quantity) {
      const left = product.quantity;
      return {
        status: 400,
        msg:
          left > 0
            ? `Only ${left} of ${product.name} left in stock.`
            : `${product.name} is out of stock!`,
      };
    }
    products.push({ product, quantity: item.quantity });
  }
  return { products };
}

// Check the user's cart (as saved on the server) before paying.
userRouter.post("/api/check-stock", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user);
    const result = await checkCartStock(user.cart);
    if (result.msg) {
      return res.status(result.status).json({ msg: result.msg });
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// order product
userRouter.post("/api/order", auth, async (req, res) => {
  try {
    const { cart, totalPrice, address } = req.body;
    if (typeof address !== "string" || !address.trim()) {
      return res.status(400).json({ msg: "Address is required." });
    }

    // 1. Check every product first, so no stock changes if one fails.
    //    (Checked again here: stock may change between check-stock and now.)
    const result = await checkCartStock(cart);
    if (result.msg) {
      return res.status(result.status).json({ msg: result.msg });
    }
    const { products } = result;

    // 2. All available → lower the stock.
    for (const p of products) {
      p.product.quantity -= p.quantity;
      await p.product.save();
    }

    let user = await User.findById(req.user);
    user.cart = [];
    user = await user.save();

    let order = new Order({
      products,
      totalPrice,
      address,
      userId: req.user,
      orderedAt: new Date().getTime(),
    });
    order = await order.save();
    res.json(order);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

userRouter.get("/api/orders/me", auth, async (req, res) => {
  try {
    // Newest first.
    const orders = await Order.find({ userId: req.user }).sort({ orderedAt: -1 });
    res.json(orders);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = userRouter;
