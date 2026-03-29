// routes/orders.js
const express  = require('express');
const Order    = require('../models/Order');
const MenuItem = require('../models/MenuItem');

const router = express.Router();

// ── Helper: calculate totalPrice from the items array ─────────────────────────
async function calculateTotalPrice(items) {
  // Extract unique menuItem IDs
  const menuItemIds = items.map((i) => i.menuItem);

  // Fetch all referenced menu items in one query
  const menuItems = await MenuItem.find({ _id: { $in: menuItemIds } });

  // Build a price map  { id -> price }
  const priceMap = {};
  menuItems.forEach((mi) => {
    priceMap[mi._id.toString()] = mi.price;
  });

  // Calculate total
  let total = 0;
  for (const item of items) {
    const price = priceMap[item.menuItem.toString()];
    if (price === undefined) {
      throw new Error(`Menu item not found: ${item.menuItem}`);
    }
    total += price * item.quantity;
  }

  return total;
}

// ── POST /orders – place an order ─────────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { student, items } = req.body;

    // Basic validation
    if (!student) {
      return res.status(400).json({ error: 'student field is required' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items must be a non-empty array' });
    }

    // Calculate total price
    const totalPrice = await calculateTotalPrice(items);

    // Create & save order
    const order = new Order({ student, items, totalPrice, status: 'PLACED' });
    await order.save();

    // Re-fetch with populated references for a rich response
    const populated = await Order.findById(order._id)
      .populate('student')
      .populate('items.menuItem');

    res.status(201).json(populated);
  } catch (err) {
    console.error('Error placing order:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// ── GET /orders – paginated list of orders ────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    // Pagination parameters (defaults: page=1, limit=10)
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.max(1, parseInt(req.query.limit) || 10);
    const skip  = (page - 1) * limit;

    const [orders, totalOrders] = await Promise.all([
      Order.find()
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('student')
        .populate('items.menuItem'),
      Order.countDocuments(),
    ]);

    res.json({
      page,
      limit,
      totalOrders,
      totalPages: Math.ceil(totalOrders / limit),
      orders,
    });
  } catch (err) {
    console.error('Error fetching orders:', err.message);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /orders/:id – get a single order ─────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('student')
      .populate('items.menuItem');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json(order);
  } catch (err) {
    console.error('Error fetching order:', err.message);
    res.status(400).json({ error: 'Invalid order ID' });
  }
});

// ── PATCH /orders/:id/status – update order status ───────────────────────────
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;

    const allowedStatuses = ['PLACED', 'PREPARING', 'DELIVERED', 'CANCELLED'];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        error: `Invalid status. Allowed values: ${allowedStatuses.join(', ')}`,
      });
    }

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true, runValidators: true }
    )
      .populate('student')
      .populate('items.menuItem');

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json(order);
  } catch (err) {
    console.error('Error updating order status:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// ── DELETE /orders/:id – delete an order ─────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const order = await Order.findByIdAndDelete(req.params.id);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    res.json({ message: 'Order deleted successfully', orderId: req.params.id });
  } catch (err) {
    console.error('Error deleting order:', err.message);
    res.status(400).json({ error: 'Invalid order ID' });
  }
});

module.exports = router;
