const express = require("express");
const adminRouter = express.Router();
const admin = require("../middlewares/admin");
const { Product } = require("../models/product");
const Order = require("../models/order");
const { notifyNewProduct } = require("../firebase");
const { PromiseProvider } = require("mongoose");

// Add product
adminRouter.post("/admin/add-product", admin, async (req, res) => {
  try {
    const { name, description, images, quantity, price, category } = req.body;
    let product = new Product({
      name,
      description,
      images,
      quantity,
      price,
      category,
    });
    product = await product.save();
    res.json(product);
    // After answering: the admin doesn't wait for Firebase.
    notifyNewProduct(product);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get all your products
adminRouter.get("/admin/get-products", admin, async (req, res) => {
  try {
    // Pages start at 0: page=0 → first `size` products, page=1 → next ones...
    const page = Math.max(parseInt(req.query.page) || 0, 0);
    const size = parseInt(req.query.size) || 10;
    // Run both queries at the same time.
    const [data, totalElements] = await Promise.all([
      Product.find({})
        .sort({ _id: -1 }) // newest first, and a stable order between pages
        .skip(page * size)
        .limit(size),
      Product.countDocuments({}), // all products in the DB
    ]);
    res.json({ data, totalElements });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Delete the product
adminRouter.post("/admin/delete-product", admin, async (req, res) => {
  try {
    const { id } = req.body;
    let product = await Product.findByIdAndDelete(id);
    res.json(product);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

adminRouter.get("/admin/get-orders", admin, async (req, res) => {
  try {
    // Newest first.
    const orders = await Order.find({}).sort({ orderedAt: -1 });
    res.json(orders);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// status: 0 Pending, 1 Completed, 2 Received, 3 Delivered
adminRouter.post("/admin/change-order-status", admin, async (req, res) => {
  try {
    const { id, status } = req.body;
    if (!Number.isInteger(status) || status < 0 || status > 3) {
      return res.status(400).json({ msg: "Invalid order status." });
    }
    let order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({ msg: "Order not found." });
    }
    order.status = status;
    order = await order.save();
    res.json(order);
  } catch (e) {
    if (e.name === "CastError") {
      return res.status(400).json({ msg: "Invalid order id." });
    }
    res.status(500).json({ error: e.message });
  }
});

adminRouter.get("/admin/analytics", admin, async (req, res) => {
  try {
    const orders = await Order.find({});
    let totalEarnings = 0;
    const byCategory = {}; // e.g. { Mobiles: 999, Books: 20 }

    // Add each sold product to the total and to its OWN category only
    // (one order can contain products from several categories).
    for (const order of orders) {
      for (const { product, quantity } of order.products) {
        const earned = quantity * product.price;
        totalEarnings += earned;
        byCategory[product.category] =
          (byCategory[product.category] ?? 0) + earned;
      }
    }

    res.json({
      totalEarnings,
      mobileEarnings: byCategory["Mobiles"] ?? 0,
      essentialEarnings: byCategory["Essentials"] ?? 0,
      applianceEarnings: byCategory["Appliances"] ?? 0,
      booksEarnings: byCategory["Books"] ?? 0,
      fashionEarnings: byCategory["Fashion"] ?? 0,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = adminRouter;
