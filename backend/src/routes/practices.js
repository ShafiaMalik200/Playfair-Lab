const express = require("express");
const mongoose = require("mongoose");
const Practice = require("../models/Practice");

const router = express.Router();

// Get all saved practices
router.get("/", async (req, res, next) => {
  try {
    const requested = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requested)
      ? Math.min(Math.max(requested, 1), 1000)
      : 100;

    const items = await Practice.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({
      success: true,
      count: items.length,
      items
    });
  } catch (error) {
    next(error);
  }
});

// Save a new practice
router.post("/", async (req, res, next) => {
  try {
    const {
      label,
      mode,
      keyword,
      input_text,
      output_text,
      pair_count
    } = req.body || {};

    if (!["Encrypt", "Decrypt"].includes(mode)) {
      return res.status(400).json({
        success: false,
        message: "Mode must be Encrypt or Decrypt."
      });
    }

    if (
      typeof input_text !== "string" ||
      !input_text.trim() ||
      input_text.length > 400
    ) {
      return res.status(400).json({
        success: false,
        message: "Input text is required and must be 400 characters or fewer."
      });
    }

    if (
      typeof output_text !== "string" ||
      !output_text.trim() ||
      output_text.length > 700
    ) {
      return res.status(400).json({
        success: false,
        message: "Output text is required and must be 700 characters or fewer."
      });
    }

    const pairs = Number(pair_count);

    if (!Number.isInteger(pairs) || pairs < 0) {
      return res.status(400).json({
        success: false,
        message: "Pair count must be a non-negative integer."
      });
    }

    const item = await Practice.create({
      label: typeof label === "string"
        ? label.trim().slice(0, 80)
        : "Practice run",
      mode,
      keyword: typeof keyword === "string"
        ? keyword.trim().slice(0, 60)
        : "",
      input_text,
      output_text,
      pair_count: pairs
    });

    res.status(201).json({
      success: true,
      item
    });
  } catch (error) {
    next(error);
  }
});

// Delete ALL saved practices
router.delete("/", async (req, res, next) => {
  try {
    const result = await Practice.deleteMany({});

    res.json({
      success: true,
      message: "All saved practices deleted successfully.",
      deletedCount: result.deletedCount
    });
  } catch (error) {
    next(error);
  }
});

// Delete ONE saved practice
router.delete("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid practice ID."
      });
    }

    const deleted = await Practice.findByIdAndDelete(req.params.id);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Practice not found."
      });
    }

    res.json({
      success: true,
      message: "Practice deleted."
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;