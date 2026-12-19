const mongoose = require("mongoose");

const practiceSchema = new mongoose.Schema(
  {
    label: { type: String, trim: true, maxlength: 80, default: "Practice run" },
    mode: { type: String, enum: ["Encrypt", "Decrypt"], required: true },
    keyword: { type: String, trim: true, maxlength: 60, default: "" },
    input_text: { type: String, required: true, maxlength: 400 },
    output_text: { type: String, required: true, maxlength: 700 },
    pair_count: { type: Number, min: 0, required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Practice", practiceSchema);
