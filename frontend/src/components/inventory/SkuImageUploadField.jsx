import React, { useRef } from "react";
import { FiUpload, FiX } from "react-icons/fi";
import { SkuImagePreview } from "./SkuImageThumbnail";
import { showError } from "../shared/NotificationContainer";

const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
const MAX_SIZE = 5 * 1024 * 1024;

export default function SkuImageUploadField({
  skuId,
  existingImageFileName,
  imageFile,
  setImageFile,
  localPreviewUrl,
  setLocalPreviewUrl,
  removeImage,
  setRemoveImage,
  disabled = false,
}) {
  const inputRef = useRef(null);

  const hasPreview = !!localPreviewUrl || (!!existingImageFileName && !removeImage);

  const validateAndSetFile = (file) => {
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      showError("Invalid File Type", "Please upload a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_SIZE) {
      showError("File Too Large", "Image must be less than 5MB.");
      return;
    }
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setImageFile(file);
    setLocalPreviewUrl(URL.createObjectURL(file));
    setRemoveImage(false);
  };

  const handleRemove = () => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setImageFile(null);
    setLocalPreviewUrl(null);
    setRemoveImage(true);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div style={{ gridColumn: "1 / -1", marginBottom: 4 }}>
      <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: "#344054", marginBottom: 8 }}>
        Product Image <span style={{ fontWeight: 400, color: "#6B7280" }}>(optional)</span>
      </label>
      <div
        style={{
          border: "2px dashed #E5E7EB",
          borderRadius: "8px",
          padding: hasPreview ? "12px" : "20px",
          background: "#F9FAFB",
          textAlign: "center",
        }}
      >
        {hasPreview ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <SkuImagePreview
              skuId={skuId}
              imageFileName={existingImageFileName}
              localPreviewUrl={localPreviewUrl}
              maxHeight={160}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                style={{
                  padding: "6px 12px",
                  fontSize: 12,
                  borderRadius: 6,
                  border: "1px solid #D0D5DD",
                  background: "#fff",
                  cursor: disabled ? "not-allowed" : "pointer",
                }}
              >
                Change Image
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={handleRemove}
                style={{
                  padding: "6px 12px",
                  fontSize: 12,
                  borderRadius: 6,
                  border: "1px solid #FECACA",
                  background: "#FEF2F2",
                  color: "#B91C1C",
                  cursor: disabled ? "not-allowed" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <FiX size={12} /> Remove
              </button>
            </div>
          </div>
        ) : (
          <label
            htmlFor="sku-image-upload-input"
            style={{
              cursor: disabled ? "not-allowed" : "pointer",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
            }}
          >
            <FiUpload size={28} color="#FF7A00" />
            <div style={{ fontSize: 13, color: "#1A1A1A", fontWeight: 600 }}>
              Click to upload or drag and drop
            </div>
            <div style={{ fontSize: 11, color: "#6B7280" }}>JPEG, PNG, or WebP up to 5MB</div>
          </label>
        )}
        <input
          ref={inputRef}
          id="sku-image-upload-input"
          type="file"
          accept="image/jpeg,image/jpg,image/png,image/webp"
          disabled={disabled}
          style={{ display: "none" }}
          onChange={(e) => {
            validateAndSetFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

export function buildSkuFormData(formattedData, { imageFile, removeImage } = {}) {
  const formData = new FormData();
  Object.entries(formattedData).forEach(([key, value]) => {
    if (value === undefined) return;
    if (key === "service_ids") {
      formData.append(key, JSON.stringify(Array.isArray(value) ? value : []));
      return;
    }
    if (key === "attributes" && typeof value === "object") {
      formData.append(key, JSON.stringify(value));
      return;
    }
    if (value === null) {
      formData.append(key, "");
      return;
    }
    formData.append(key, String(value));
  });
  if (imageFile) {
    formData.append("image", imageFile);
  } else if (removeImage) {
    formData.append("remove_image", "true");
  }
  return formData;
}
