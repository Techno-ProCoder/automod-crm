import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { getApiUrl } from "../utils/apiPrefix";
import { showSuccess, showError } from "../components/shared/NotificationContainer";
import { buildSkuFormData } from "../components/inventory/SkuImageUploadField";

const emptySkuRow = () => ({
  code: "",
  name: "",
  category: "",
  brand: "",
  description: "",
  cost: 0,
  reorder_point: 0,
  min_quantity_ordered: null,
  is_priority_item: false,
  consumption: "absolute",
  unit_of_procurement: "pieces",
  volume_per_unit: null,
  weight_per_unit: null,
  length_per_unit: null,
  per_unit_uom: "",
  service_ids: [],
  tax_type_id: "",
  tax_rate: 0
});

const emptyFormData = () => ({
  code: "",
  name: "",
  category: "",
  brand: "",
  description: "",
  cost: 0,
  reorder_point: 0,
  min_quantity_ordered: null,
  is_priority_item: false,
  consumption: "absolute",
  unit_of_procurement: "pieces",
  volume_per_unit: null,
  weight_per_unit: null,
  length_per_unit: null,
  per_unit_uom: "",
  service_ids: [],
  tax_type_id: "",
  tax_rate: 0
});

/**
 * SKU add/edit modal state and handlers (Tier 1 Inventory parity).
 * Uses getApiUrl() so it works on /tier1/, /tier6/, etc.
 * @param {{ onSaved?: () => void }} options
 */
export function useSkuFormModal({ onSaved } = {}) {
  const [showSKUModal, setShowSKUModal] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearchTerm, setCategorySearchTerm] = useState("");
  const [validCategories, setValidCategories] = useState([]);
  const [editingSKU, setEditingSKU] = useState(null);
  const [skuFormData, setSKUFormData] = useState(emptyFormData());
  const [taxRates, setTaxRates] = useState([]);
  const [allServices, setAllServices] = useState([]);
  const [servicesDropdownOpen, setServicesDropdownOpen] = useState(false);
  const [servicesSearchTerm, setServicesSearchTerm] = useState("");
  const [servicesDropdownRow, setServicesDropdownRow] = useState(null);
  const servicesTriggerRef = useRef(null);
  const [servicesDropdownRect, setServicesDropdownRect] = useState(null);
  const bulkServicesTriggerRef = useRef({});
  const [bulkServicesDropdownRect, setBulkServicesDropdownRect] = useState(null);
  const [categoryDropdownRow, setCategoryDropdownRow] = useState(null);
  const [categoryBulkSearchTerm, setCategoryBulkSearchTerm] = useState("");
  const bulkCategoryTriggerRef = useRef({});
  const [bulkCategoryDropdownRect, setBulkCategoryDropdownRect] = useState(null);
  const [skuModalMode, setSkuModalMode] = useState("multiple");
  const [bulkSkus, setBulkSkus] = useState([emptySkuRow()]);
  const [uploadedFileData, setUploadedFileData] = useState(null);
  const [uploadingSkus, setUploadingSkus] = useState(false);
  const [showSkuViewModal, setShowSkuViewModal] = useState(false);
  const [viewingSKU, setViewingSKU] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [existingImageFileName, setExistingImageFileName] = useState(null);

  const fetchValidCategories = useCallback(async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.get(getApiUrl("skus/categories"), {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (data.success && data.categories) setValidCategories(data.categories);
    } catch (err) {
      console.error("Error fetching categories:", err);
      setValidCategories(["parts", "consumables", "chemicals", "tools", "accessories", "fluids", "filters", "electrical", "other"]);
    }
  }, []);

  const fetchServices = useCallback(async () => {
    try {
      const token = localStorage.getItem("accessToken");
      const { data } = await axios.get(getApiUrl("services"), {
        headers: { Authorization: `Bearer ${token}` },
        params: { active_only: false }
      });
      const list = data?.services ?? data?.data ?? [];
      setAllServices(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Error fetching services:", err);
      setAllServices([]);
    }
  }, []);

  useEffect(() => {
    fetchValidCategories();
    (async () => {
      try {
        const token = localStorage.getItem("accessToken");
        const { data } = await axios.get(getApiUrl("tax-rates"), { headers: { Authorization: `Bearer ${token}` } });
        if (data.success) setTaxRates(data.tax_rates || []);
      } catch (err) {
        console.error("Error fetching tax rates:", err);
      }
    })();
  }, [fetchValidCategories]);

  useEffect(() => {
    if (showSKUModal) fetchServices();
  }, [showSKUModal, fetchServices]);

  useEffect(() => {
    if (servicesDropdownOpen && servicesTriggerRef.current) {
      const rect = servicesTriggerRef.current.getBoundingClientRect();
      setServicesDropdownRect({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 280) });
    } else {
      setServicesDropdownRect(null);
    }
  }, [servicesDropdownOpen]);

  useEffect(() => {
    if (servicesDropdownRow !== null && bulkServicesTriggerRef.current[servicesDropdownRow]) {
      const rect = bulkServicesTriggerRef.current[servicesDropdownRow].getBoundingClientRect();
      setBulkServicesDropdownRect({ top: rect.bottom + 4, left: rect.left, width: Math.max(rect.width, 240) });
    } else {
      setBulkServicesDropdownRect(null);
    }
  }, [servicesDropdownRow]);

  useEffect(() => {
    if (categoryDropdownRow !== null && bulkCategoryTriggerRef.current[categoryDropdownRow]) {
      const rect = bulkCategoryTriggerRef.current[categoryDropdownRow].getBoundingClientRect();
      setBulkCategoryDropdownRect({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    } else {
      setBulkCategoryDropdownRect(null);
    }
  }, [categoryDropdownRow]);

  const resetSKUForm = useCallback(() => {
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    setSKUFormData(emptyFormData());
    setEditingSKU(null);
    setCategorySearchTerm("");
    setCategoryDropdownOpen(false);
    setServicesDropdownOpen(false);
    setServicesSearchTerm("");
    setServicesDropdownRow(null);
    setCategoryDropdownRow(null);
    setCategoryBulkSearchTerm("");
    setSkuModalMode("multiple");
    setBulkSkus([emptySkuRow()]);
    setUploadedFileData(null);
    setImageFile(null);
    setLocalPreviewUrl(null);
    setRemoveImage(false);
    setExistingImageFileName(null);
  }, [localPreviewUrl]);

  const openAddSkuModal = useCallback(() => {
    resetSKUForm();
    setShowSKUModal(true);
  }, [resetSKUForm]);

  const handleSKUEdit = useCallback((sku) => {
    setEditingSKU(sku);
    setExistingImageFileName(sku.image_file_name || null);
    setImageFile(null);
    setLocalPreviewUrl(null);
    setRemoveImage(false);
    const ids = sku.service_ids ?? (sku.services || []).map((s) => s.id ?? s).filter(Boolean);
    setSKUFormData({
      code: sku.code || "",
      name: sku.name || "",
      category: sku.category || "",
      brand: sku.brand || "",
      description: sku.description || "",
      cost: sku.cost || 0,
      reorder_point: sku.reorder_point || 0,
      min_quantity_ordered: sku.min_quantity_ordered ?? "",
      is_priority_item: !!sku.is_priority_item,
      consumption: sku.consumption === "partial" ? "partial" : "absolute",
      unit_of_procurement: sku.unit_of_procurement || "pieces",
      volume_per_unit: sku.volume_per_unit ?? "",
      weight_per_unit: sku.weight_per_unit ?? "",
      length_per_unit: sku.length_per_unit ?? "",
      per_unit_uom: sku.per_unit_uom || "",
      service_ids: Array.isArray(ids) ? ids : [],
      tax_type_id: sku.tax_type_id || "",
      tax_rate: sku.tax_rate || 0
    });
    setSkuModalMode("multiple");
    setShowSKUModal(true);
  }, []);

  const handleSKUView = useCallback((sku) => {
    setViewingSKU(sku);
    setShowSkuViewModal(true);
  }, []);

  const closeSkuViewModal = useCallback(() => {
    setShowSkuViewModal(false);
    setViewingSKU(null);
  }, []);

  const formatSkuPayload = (sku) => ({
    code: sku.code.trim(),
    name: sku.name.trim(),
    category: sku.category.trim().toLowerCase(),
    brand: sku.brand?.trim() || null,
    description: sku.description?.trim() || null,
    cost: sku.cost != null && sku.cost !== "" ? parseFloat(sku.cost) : null,
    reorder_point: sku.reorder_point != null && sku.reorder_point !== "" ? parseInt(sku.reorder_point) : null,
    min_quantity_ordered: sku.min_quantity_ordered != null && sku.min_quantity_ordered !== "" ? parseFloat(sku.min_quantity_ordered) : null,
    is_priority_item: !!sku.is_priority_item,
    consumption: sku.consumption === "partial" ? "partial" : "absolute",
    unit_of_procurement: (sku.unit_of_procurement || "pieces").trim().toLowerCase(),
    volume_per_unit: sku.volume_per_unit != null && sku.volume_per_unit !== "" ? parseFloat(sku.volume_per_unit) : null,
    weight_per_unit: sku.weight_per_unit != null && sku.weight_per_unit !== "" ? parseFloat(sku.weight_per_unit) : null,
    length_per_unit: sku.length_per_unit != null && sku.length_per_unit !== "" ? parseFloat(sku.length_per_unit) : null,
    per_unit_uom: sku.per_unit_uom?.trim() || null,
    service_ids: Array.isArray(sku.service_ids) ? sku.service_ids.filter(Boolean) : [],
    tax_type_id: sku.tax_type_id || null,
    tax_rate: sku.tax_type_id ? (parseFloat(sku.tax_rate) || 0) : 0
  });

  const handleSKUSubmit = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem("accessToken");
      const formattedData = formatSkuPayload(skuFormData);
      const formData = buildSkuFormData(formattedData, { imageFile, removeImage });
      const headers = {
        Authorization: `Bearer ${token}`,
        "Content-Type": "multipart/form-data",
      };

      if (editingSKU) {
        await axios.patch(getApiUrl(`skus/${editingSKU.id}`), formData, { headers });
        showSuccess("Success", "SKU updated successfully");
      } else {
        await axios.post(getApiUrl("skus"), formData, { headers });
        showSuccess("Success", "SKU created successfully");
      }

      onSaved?.();
      resetSKUForm();
      setShowSKUModal(false);
    } catch (err) {
      console.error("Error saving SKU:", err);
      const errorMessage = err.response?.data?.message || err.response?.data?.error || "Failed to save SKU";
      showError("Error", errorMessage);
    }
  };

  const parseCSV = (text) => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim());
    if (lines.length < 2) return [];

    const parseCSVLine = (line) => {
      const result = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') inQuotes = !inQuotes;
        else if (char === "," && !inQuotes) {
          result.push(current.trim());
          current = "";
        } else current += char;
      }
      result.push(current.trim());
      return result;
    };

    const headers = parseCSVLine(lines[0]).map((h) => h.replace(/^"|"$/g, "").trim().toLowerCase());
    const codeIdx = headers.findIndex((h) => h.includes("code") || h.includes("sku"));
    const nameIdx = headers.findIndex((h) => h.includes("name") || h.includes("product"));
    const categoryIdx = headers.findIndex((h) => h.includes("category"));
    const brandIdx = headers.findIndex((h) => h.includes("brand"));
    const descriptionIdx = headers.findIndex((h) => h.includes("description"));
    const costIdx = headers.findIndex((h) => h.includes("cost") || h.includes("price"));
    const reorderIdx = headers.findIndex((h) => h.includes("reorder") || h.includes("reorder_point"));
    const minQtyIdx = headers.findIndex((h) => h.includes("min_quantity") || h.includes("min qty") || h.includes("min_quantity_ordered"));
    const priorityIdx = headers.findIndex((h) => h.includes("priority") || h.includes("is_priority"));
    const consumptionIdx = headers.findIndex((h) => h.includes("consumption"));
    const uomIdx = headers.findIndex((h) => h.includes("unit of procurement") || h.includes("unit_of_procurement") || h === "uom");
    const volumeIdx = headers.findIndex((h) => h.includes("volume per unit") || h.includes("volume_per_unit"));
    const weightIdx = headers.findIndex((h) => h.includes("weight per unit") || h.includes("weight_per_unit"));
    const lengthIdx = headers.findIndex((h) => h.includes("length per unit") || h.includes("length_per_unit"));
    const perUnitUomIdx = headers.findIndex((h) => h.includes("per unit uom") || h.includes("per_unit_uom"));
    const servicesIdx = headers.findIndex((h) => h.includes("service_ids") || h.includes("service ids") || h.includes("services"));
    const taxTypeIdx = headers.findIndex((h) => h.includes("tax_type_id") || h.includes("tax type id") || h.includes("tax type"));
    const taxRateIdx = headers.findIndex((h) => h.includes("tax_rate") || h.includes("tax rate"));

    if (codeIdx === -1 || nameIdx === -1) throw new Error('CSV must contain "Code" (or "SKU") and "Name" columns');

    const parsed = [];
    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]).map((v) => v.replace(/^"|"$/g, "").trim());
      if (values.length === 0) continue;
      const code = values[codeIdx] || "";
      const name = values[nameIdx] || "";
      if (!code || !name) continue;
      const consumptionVal = consumptionIdx >= 0 ? (values[consumptionIdx] || "").toLowerCase() : "";
      const serviceIdsRaw = servicesIdx >= 0 ? values[servicesIdx] || "" : "";
      const serviceIds = serviceIdsRaw
        ? serviceIdsRaw.split(/[|,;]/).map((v) => parseInt(String(v).trim(), 10)).filter((v) => !Number.isNaN(v))
        : [];
      parsed.push({
        code,
        name,
        category: (values[categoryIdx] || "").toLowerCase(),
        brand: values[brandIdx] || "",
        description: descriptionIdx >= 0 ? values[descriptionIdx] || "" : "",
        cost: values[costIdx] ? parseFloat(values[costIdx]) || 0 : 0,
        reorder_point: values[reorderIdx] ? parseInt(values[reorderIdx]) || 0 : 0,
        min_quantity_ordered: minQtyIdx >= 0 && values[minQtyIdx] ? parseFloat(values[minQtyIdx]) || null : null,
        is_priority_item: priorityIdx >= 0 && values[priorityIdx]
          ? ["true", "yes", "1"].includes(String(values[priorityIdx]).toLowerCase())
          : false,
        consumption: consumptionVal === "partial" ? "partial" : "absolute",
        unit_of_procurement: uomIdx >= 0 ? (values[uomIdx] || "pieces").toLowerCase() : "pieces",
        volume_per_unit: volumeIdx >= 0 && values[volumeIdx] ? parseFloat(values[volumeIdx]) || null : null,
        weight_per_unit: weightIdx >= 0 && values[weightIdx] ? parseFloat(values[weightIdx]) || null : null,
        length_per_unit: lengthIdx >= 0 && values[lengthIdx] ? parseFloat(values[lengthIdx]) || null : null,
        per_unit_uom: perUnitUomIdx >= 0 ? values[perUnitUomIdx] || "" : "",
        service_ids: serviceIds,
        tax_type_id: taxTypeIdx >= 0 ? String(values[taxTypeIdx] || "").trim() : "",
        tax_rate: taxRateIdx >= 0 && values[taxRateIdx] ? parseFloat(values[taxRateIdx]) || 0 : 0
      });
    }
    return parsed;
  };

  const parseExcel = async (file) => {
    let XLSX;
    try {
      XLSX = await import("xlsx");
    } catch {
      throw new Error("Excel parsing requires xlsx library. Please install it: npm install xlsx");
    }
    const reader = new FileReader();
    return new Promise((resolve, reject) => {
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: "array" });
          const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
          const jsonData = XLSX.utils.sheet_to_json(firstSheet, { header: 1 });
          if (jsonData.length < 2) {
            resolve([]);
            return;
          }
          const headers = jsonData[0].map((h) => String(h || "").trim().toLowerCase());
          const codeIdx = headers.findIndex((h) => h.includes("code") || h.includes("sku"));
          const nameIdx = headers.findIndex((h) => h.includes("name") || h.includes("product"));
          const categoryIdx = headers.findIndex((h) => h.includes("category"));
          const brandIdx = headers.findIndex((h) => h.includes("brand"));
          const descriptionIdx = headers.findIndex((h) => h.includes("description"));
          const costIdx = headers.findIndex((h) => h.includes("cost") || h.includes("price"));
          const reorderIdx = headers.findIndex((h) => h.includes("reorder") || h.includes("reorder_point"));
          const minQtyIdx = headers.findIndex((h) => h.includes("min_quantity") || h.includes("min qty") || h.includes("min_quantity_ordered"));
          const priorityIdx = headers.findIndex((h) => h.includes("priority") || h.includes("is_priority"));
          const consumptionIdx = headers.findIndex((h) => h.includes("consumption"));
          const uomIdx = headers.findIndex((h) => h.includes("unit of procurement") || h.includes("unit_of_procurement") || h === "uom");
          const volumeIdx = headers.findIndex((h) => h.includes("volume per unit") || h.includes("volume_per_unit"));
          const weightIdx = headers.findIndex((h) => h.includes("weight per unit") || h.includes("weight_per_unit"));
          const lengthIdx = headers.findIndex((h) => h.includes("length per unit") || h.includes("length_per_unit"));
          const perUnitUomIdx = headers.findIndex((h) => h.includes("per unit uom") || h.includes("per_unit_uom"));
          const servicesIdx = headers.findIndex((h) => h.includes("service_ids") || h.includes("service ids") || h.includes("services"));
          const taxTypeIdx = headers.findIndex((h) => h.includes("tax_type_id") || h.includes("tax type id") || h.includes("tax type"));
          const taxRateIdx = headers.findIndex((h) => h.includes("tax_rate") || h.includes("tax rate"));
          if (codeIdx === -1 || nameIdx === -1) {
            reject(new Error('Excel file must contain "Code" (or "SKU") and "Name" columns'));
            return;
          }
          const parsed = [];
          for (let i = 1; i < jsonData.length; i++) {
            const row = jsonData[i];
            if (!row || row.length === 0) continue;
            const code = String(row[codeIdx] || "").trim();
            const name = String(row[nameIdx] || "").trim();
            if (!code || !name) continue;
            const consumptionVal = consumptionIdx >= 0 ? String(row[consumptionIdx] || "").trim().toLowerCase() : "";
            const serviceIdsRaw = servicesIdx >= 0 ? String(row[servicesIdx] || "").trim() : "";
            const serviceIds = serviceIdsRaw
              ? serviceIdsRaw.split(/[|,;]/).map((v) => parseInt(String(v).trim(), 10)).filter((v) => !Number.isNaN(v))
              : [];
            parsed.push({
              code,
              name,
              category: String(row[categoryIdx] || "").trim().toLowerCase(),
              brand: String(row[brandIdx] || "").trim() || null,
              description: descriptionIdx >= 0 ? String(row[descriptionIdx] || "").trim() : "",
              cost: row[costIdx] !== undefined && row[costIdx] !== null ? parseFloat(row[costIdx]) || 0 : 0,
              reorder_point: row[reorderIdx] !== undefined && row[reorderIdx] !== null ? parseInt(row[reorderIdx]) || 0 : 0,
              min_quantity_ordered: minQtyIdx >= 0 && row[minQtyIdx] !== undefined && row[minQtyIdx] !== null && String(row[minQtyIdx]).trim() !== ""
                ? parseFloat(row[minQtyIdx]) || null
                : null,
              is_priority_item: priorityIdx >= 0 && row[priorityIdx] !== undefined && row[priorityIdx] !== null
                ? ["true", "yes", "1"].includes(String(row[priorityIdx]).toLowerCase())
                : false,
              consumption: consumptionVal === "partial" ? "partial" : "absolute",
              unit_of_procurement: uomIdx >= 0 ? String(row[uomIdx] || "pieces").trim().toLowerCase() : "pieces",
              volume_per_unit: volumeIdx >= 0 && row[volumeIdx] !== undefined && row[volumeIdx] !== null && String(row[volumeIdx]).trim() !== ""
                ? parseFloat(row[volumeIdx]) || null
                : null,
              weight_per_unit: weightIdx >= 0 && row[weightIdx] !== undefined && row[weightIdx] !== null && String(row[weightIdx]).trim() !== ""
                ? parseFloat(row[weightIdx]) || null
                : null,
              length_per_unit: lengthIdx >= 0 && row[lengthIdx] !== undefined && row[lengthIdx] !== null && String(row[lengthIdx]).trim() !== ""
                ? parseFloat(row[lengthIdx]) || null
                : null,
              per_unit_uom: perUnitUomIdx >= 0 ? String(row[perUnitUomIdx] || "").trim() : "",
              service_ids: serviceIds,
              tax_type_id: taxTypeIdx >= 0 ? String(row[taxTypeIdx] || "").trim() : "",
              tax_rate: taxRateIdx >= 0 && row[taxRateIdx] !== undefined && row[taxRateIdx] !== null && String(row[taxRateIdx]).trim() !== ""
                ? parseFloat(row[taxRateIdx]) || 0
                : 0
            });
          }
          resolve(parsed);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsArrayBuffer(file);
    });
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fileName = file.name.toLowerCase();
    try {
      let parsedData = [];
      if (fileName.endsWith(".csv")) {
        parsedData = parseCSV(await file.text());
      } else if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls")) {
        parsedData = await parseExcel(file);
      } else {
        showError("Invalid File", "Please upload a CSV or Excel file (.csv, .xlsx, .xls)");
        return;
      }
      if (parsedData.length === 0) {
        showError("No Data Found", "No valid data found in the file.");
        return;
      }
      setUploadedFileData({ fileName: file.name, count: parsedData.length });
      setBulkSkus(parsedData.map((p) => ({ ...p, service_ids: p.service_ids ?? [], tax_type_id: p.tax_type_id ?? "", tax_rate: p.tax_rate ?? 0 })));
      setSkuModalMode("multiple");
    } catch (err) {
      showError("Parse Error", "Error parsing file: " + (err.message || "Unknown error"));
    }
    e.target.value = "";
  };

  const downloadSkuUploadTemplate = () => {
    const templateHeaders = ["Code*", "Name*", "Category*", "Brand (optional)", "Description (optional)", "Unit of Procurement (optional)", "Volume Per Unit (optional)", "Weight Per Unit (optional)", "Length Per Unit (optional)", "Per Unit UoM (optional)", "Service IDs (optional)", "Cost (optional)", "Reorder Point (optional)", "Min Quantity Ordered (optional)", "Is Priority Item (optional)", "Consumption (optional)", "Tax Type ID (optional)", "Tax Rate (optional)"];
    const sampleRow = ["CC1001", "Engine Oil 1L", "lubricants", "Castrol", "Premium synthetic engine oil", "litre", "1", "", "", "litre", "3|7", "450", "12", "6", "false", "partial", "", "18"];
    const csvContent = [templateHeaders, sampleRow].map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "sku-upload-template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const addBulkSKU = () => setBulkSkus([...bulkSkus, emptySkuRow()]);
  const removeBulkSKU = (index) => setBulkSkus(bulkSkus.filter((_, i) => i !== index));
  const updateBulkSKU = (index, field, value) => {
    const updated = [...bulkSkus];
    updated[index] = { ...updated[index], [field]: value };
    setBulkSkus(updated);
  };

  const handleBulkSKUSubmit = async (e) => {
    e.preventDefault();
    if (bulkSkus.length === 0) {
      showError("Validation Error", "Please add at least one SKU");
      return;
    }
    const invalidSkus = bulkSkus.filter((sku) => !sku.name.trim() || !sku.category.trim());
    if (invalidSkus.length > 0) {
      showError("Validation Error", "Please fill in Name and Category for all SKUs");
      return;
    }
    try {
      setUploadingSkus(true);
      const token = localStorage.getItem("accessToken");
      const promises = bulkSkus.map((sku) => {
        const selectedTax = taxRates.find((t) => String(t.id) === String(sku.tax_type_id));
        const formattedData = {
          ...formatSkuPayload(sku),
          tax_rate: selectedTax ? selectedTax.rate : parseFloat(sku.tax_rate) || 0
        };
        return axios.post(getApiUrl("skus"), formattedData, { headers: { Authorization: `Bearer ${token}` } });
      });
      const results = await Promise.allSettled(promises);
      const successful = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.filter((r) => r.status === "rejected").length;
      if (successful > 0) onSaved?.();
      if (failed > 0) {
        const errors = results
          .filter((r) => r.status === "rejected")
          .map((r) => r.reason?.response?.data?.message || r.reason?.message || "Unknown error")
          .join("\n");
        showError("Partial Success", `${successful} SKU(s) created. ${failed} failed:\n${errors}`);
      } else {
        showSuccess("Success", `${successful} SKU(s) created successfully!`);
      }
      resetSKUForm();
      setShowSKUModal(false);
    } catch (err) {
      showError("Error", "Failed to create SKUs: " + (err.response?.data?.message || err.message));
    } finally {
      setUploadingSkus(false);
    }
  };

  const closeSkuModal = () => {
    setShowSKUModal(false);
    resetSKUForm();
  };

  return {
    showSKUModal,
    setShowSKUModal,
    openAddSkuModal,
    closeSkuModal,
    categoryDropdownOpen,
    setCategoryDropdownOpen,
    categorySearchTerm,
    setCategorySearchTerm,
    validCategories,
    editingSKU,
    skuFormData,
    setSKUFormData,
    taxRates,
    allServices,
    servicesDropdownOpen,
    setServicesDropdownOpen,
    servicesSearchTerm,
    setServicesSearchTerm,
    servicesDropdownRow,
    setServicesDropdownRow,
    servicesTriggerRef,
    servicesDropdownRect,
    bulkServicesTriggerRef,
    bulkServicesDropdownRect,
    categoryDropdownRow,
    setCategoryDropdownRow,
    categoryBulkSearchTerm,
    setCategoryBulkSearchTerm,
    bulkCategoryTriggerRef,
    bulkCategoryDropdownRect,
    skuModalMode,
    setSkuModalMode,
    bulkSkus,
    uploadedFileData,
    setUploadedFileData,
    uploadingSkus,
    resetSKUForm,
    handleSKUEdit,
    handleSKUView,
    closeSkuViewModal,
    showSkuViewModal,
    viewingSKU,
    handleSKUSubmit,
    handleFileUpload,
    downloadSkuUploadTemplate,
    addBulkSKU,
    removeBulkSKU,
    updateBulkSKU,
    handleBulkSKUSubmit,
    setBulkSkus,
    imageFile,
    setImageFile,
    localPreviewUrl,
    setLocalPreviewUrl,
    removeImage,
    setRemoveImage,
    existingImageFileName,
    setExistingImageFileName
  };
}
