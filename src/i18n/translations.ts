import { Language } from '../types';

export interface TranslationDict {
  appTitle: string;
  nav: {
    imagesToPdf: string;
    pdfToImages: string;
    editor: string;
    enhance: string;
    translate: string;
    settings: string;
  };
  common: {
    dropOrClick: string;
    supportedImages: string;
    supportedPdf: string;
    remove: string;
    clearAll: string;
    download: string;
    processing: string;
    cancel: string;
    apply: string;
    reset: string;
    resetToDefault: string;
    pages: string;
    page: string;
    pixels: string;
    mb: string;
    kb: string;
    errorInvalidFile: string;
    missingApiKeyError: string;
    openSettings: string;
    clearPageFile: string;
    noFileOnPage: string;
    undo: string;
    wheelZoomHint: string;
    panZoomHint: string;
  };
  imagesToPdf: {
    title: string;
    subtitle: string;
    dropTitle: string;
    dropSubtitle: string;
    addMore: string;
    dragHint: string;
    optionsTitle: string;
    pageSize: string;
    pageSizeFit: string;
    orientation: string;
    orientationAuto: string;
    orientationPortrait: string;
    orientationLandscape: string;
    margins: string;
    marginNone: string;
    marginSmall: string;
    marginMedium: string;
    marginLarge: string;
    convertButton: string;
    converting: string;
    emptyTitle: string;
    emptyDesc: string;
    moveLeft: string;
    moveRight: string;
    imagesCount: string;
  };
  pdfToImages: {
    title: string;
    dropTitle: string;
    dropSubtitle: string;
    exportOptions: string;
    format: string;
    dpi: string;
    pageRange: string;
    pageRangePlaceholder: string;
    pageRangeAll: string;
    pageRangeHint: string;
    pageRangeError: string;
    exportButton: string;
    exporting: string;
    loadingPdf: string;
    selectedPagesCount: string;
    emptyTitle: string;
    emptyDesc: string;
    previewLabel: string;
  };
  editor: {
    title: string;
    dropTitle: string;
    dropSubtitle: string;
    changeImage: string;
    transformTitle: string;
    rotateLeft: string;
    rotateRight: string;
    flipH: string;
    flipV: string;
    crop: string;
    applyCrop: string;
    cancelCrop: string;
    resetCrop: string;
    cropHint: string;
    tiltTitle: string;
    tiltAngle: string;
    tiltHorizontal: string;
    tiltVertical: string;
    tiltLeft: string;
    tiltRight: string;
    tiltUp: string;
    tiltDown: string;
    resetTilt: string;
    adjustmentsTitle: string;
    brightness: string;
    contrast: string;
    saturation: string;
    sharpness: string;
    resetAdjustments: string;
    showOriginal: string;
    exportTitle: string;
    saveSize: string;
    outputDimensions: string;
    format: string;
    saveButton: string;
    saving: string;
    sendToTitle: string;
    emptyTitle: string;
    emptyDesc: string;
    eraser: string;
    eraserDone: string;
    eraserSize: string;
    eraserMode: string;
    eraserAuto: string;
    eraserWhite: string;
    eraserTransparent: string;
    eraserClear: string;
    eraserHint: string;
  };
  pdfEditor: {
    pagesTitle: string;
    addPages: string;
    duplicatePage: string;
    deletePage: string;
    moveEarlier: string;
    moveLater: string;
    toolView: string;
    toolCrop: string;
    toolEraser: string;
    toolEraseWatermark: string;
    toolWhiteout: string;
    toolText: string;
    toolHighlight: string;
    toolDraw: string;
    undoAnnotation: string;
    clearAnnotations: string;
    applyRotationAll: string;
    applyCropAll: string;
    applyToneAll: string;
    hintEraser: string;
    hintEraseWatermark: string;
    hintWhiteout: string;
    hintHighlight: string;
    hintText: string;
    hintDraw: string;
    watermarkTitle: string;
    watermarkAutoToggle: string;
    watermarkModeLabel: string;
    watermarkModeAll: string;
    watermarkModeGray: string;
    watermarkModeColored: string;
    watermarkStrength: string;
    inkProtection: string;
    applyWatermarkAll: string;
    drawWatermarkBox: string;
    annotationsTitle: string;
    textInputLabel: string;
    textPlaceholder: string;
    fontSize: string;
    color: string;
    penSize: string;
    cleanScanBw: string;
    exportDpi: string;
    savePdfButton: string;
    savingPdf: string;
    savePagePng: string;
    resetPage: string;
    sendToPdfToImages: string;
  };
  enhance: {
    title: string;
    dropTitle: string;
    dropSubtitle: string;
    changeImage: string;
    controlsTitle: string;
    upscaleFactor: string;
    upscaleBadge: string;
    aiSectionTitle: string;
    aiPresetAuto: string;
    aiPresetVivid: string;
    aiPresetPortrait: string;
    aiPresetLowlight: string;
    aiPresetDocument: string;
    aiAnalyzeButton: string;
    aiAnalyzing: string;
    aiResetTone: string;
    denoiseStrength: string;
    sharpenStrength: string;
    brightness: string;
    contrast: string;
    saturation: string;
    warmth: string;
    enhanceButton: string;
    enhancing: string;
    beforeLabel: string;
    afterLabel: string;
    sliderHint: string;
    originalSize: string;
    enhancedSize: string;
    downloadFormat: string;
    downloadButton: string;
    emptyTitle: string;
    emptyDesc: string;
    readyPrompt: string;
    zoomIn: string;
    zoomOut: string;
    zoomFit: string;
    panHint: string;
  };
  translate: {
    title: string;
    subtitle: string;
    dropTitle: string;
    dropSubtitle: string;
    changeFile: string;
    sourceAuto: string;
    arabic: string;
    english: string;
    swapLanguages: string;
    toneLabel: string;
    toneNatural: string;
    toneFormal: string;
    toneConcise: string;
    pageRange: string;
    pageRangePlaceholder: string;
    pageRangeHint: string;
    pageRangeError: string;
    selectedPages: string;
    translateButton: string;
    translating: string;
    translatingPage: string;
    loadingFile: string;
    copyTranslation: string;
    copied: string;
    downloadTxt: string;
    downloadPdf: string;
    detectedLabel: string;
    originalDocument: string;
    translatedDocument: string;
    emptyTitle: string;
    emptyDesc: string;
    readyToTranslate: string;
    noTextFound: string;
  };
  settings: {
    title: string;
    languageLabel: string;
    arabicTitle: string;
    arabicDesc: string;
    englishTitle: string;
    englishDesc: string;
    appearanceLabel: string;
    themeDark: string;
    themeLight: string;
    themeSystem: string;
    exportDefaultsTitle: string;
    jpegQuality: string;
    jpegQualityHint: string;
    resetDefaults: string;
    savedNote: string;
    geminiKeyTitle: string;
    geminiKeyDesc: string;
    geminiKeyPlaceholder: string;
    saveKey: string;
    removeKey: string;
    keySavedStatus: string;
    noKeyStatus: string;
    showKey: string;
    hideKey: string;
  };
}

export const translations: Record<Language, TranslationDict> = {
  en: {
    appTitle: 'Converter Pro',
    nav: {
      imagesToPdf: 'Images to PDF',
      pdfToImages: 'PDF to Images',
      editor: 'Editor',
      enhance: 'Enhance',
      translate: 'Translate',
      settings: 'Settings',
    },
    common: {
      dropOrClick: 'or click to choose from your device',
      supportedImages: 'Supports JPG, PNG, WEBP, BMP, GIF',
      supportedPdf: 'Supports PDF files',
      remove: 'Remove',
      clearAll: 'Clear all',
      download: 'Download',
      processing: 'Processing...',
      cancel: 'Cancel',
      apply: 'Apply',
      reset: 'Reset',
      resetToDefault: 'Reset to default',
      pages: 'pages',
      page: 'Page',
      pixels: 'px',
      mb: 'MB',
      kb: 'KB',
      errorInvalidFile: 'Unsupported file format selected.',
      missingApiKeyError: 'No Gemini API key found. Please open Settings and add your API key to use AI features.',
      openSettings: 'Open Settings',
      clearPageFile: 'Clear file from this page',
      noFileOnPage: 'No file loaded on this page',
      undo: 'Undo',
      wheelZoomHint: 'Mouse wheel to zoom',
      panZoomHint: 'Wheel to zoom · Left-drag to move',
    },
    imagesToPdf: {
      title: 'Images to PDF',
      subtitle: 'Combine and reorder multiple images into a single PDF document',
      dropTitle: 'Drag & drop images here',
      dropSubtitle: 'or click to choose JPG, PNG, WEBP, BMP, or GIF files',
      addMore: 'Add images',
      dragHint: 'Drag thumbnails to reorder pages',
      optionsTitle: 'PDF Options',
      pageSize: 'Page size',
      pageSizeFit: 'Fit to image',
      orientation: 'Orientation',
      orientationAuto: 'Auto',
      orientationPortrait: 'Portrait',
      orientationLandscape: 'Landscape',
      margins: 'Margins',
      marginNone: 'None',
      marginSmall: 'Small',
      marginMedium: 'Medium',
      marginLarge: 'Large',
      convertButton: 'Convert to PDF',
      converting: 'Generating PDF...',
      emptyTitle: 'No images added yet',
      emptyDesc: 'Drop images above to arrange pages and export a clean PDF.',
      moveLeft: 'Move earlier',
      moveRight: 'Move later',
      imagesCount: 'images',
    },
    pdfToImages: {
      title: 'PDF to Images',
      dropTitle: 'Drag & drop a PDF file here',
      dropSubtitle: 'or click to choose a PDF from your device',
      exportOptions: 'Export Options',
      format: 'Format',
      dpi: 'Resolution (DPI)',
      pageRange: 'Pages',
      pageRangePlaceholder: 'e.g. 1-3, 5 (empty for all)',
      pageRangeAll: 'All',
      pageRangeHint: 'Leave blank for all pages, or specify ranges like 1-3, 5',
      pageRangeError: 'Invalid page range. Use numbers and ranges between 1 and',
      exportButton: 'Export Images (ZIP)',
      exporting: 'Rendering & zipping pages...',
      loadingPdf: 'Loading PDF pages...',
      selectedPagesCount: 'selected pages',
      emptyTitle: 'No PDF loaded',
      emptyDesc: 'Drop a PDF file above to preview pages and export high-DPI images.',
      previewLabel: 'Page preview',
    },
    editor: {
      title: 'Image & PDF Editor',
      dropTitle: 'Drag & drop an image or PDF file to edit',
      dropSubtitle: 'Supports PDF, JPG, PNG, WEBP, BMP, GIF',
      changeImage: 'Replace image or PDF',
      transformTitle: 'Transform & Crop',
      rotateLeft: 'Rotate Left',
      rotateRight: 'Rotate Right',
      flipH: 'Flip H',
      flipV: 'Flip V',
      crop: 'Crop',
      applyCrop: 'Apply Crop',
      cancelCrop: 'Cancel',
      resetCrop: 'Reset Crop',
      cropHint: 'Drag on the image or adjust corners to select the crop area',
      tiltTitle: 'Tilt & Perspective',
      tiltAngle: 'Straighten Angle',
      tiltHorizontal: 'Horizontal Tilt (Left / Right)',
      tiltVertical: 'Vertical Tilt (Up / Down)',
      tiltLeft: 'Tilt Left',
      tiltRight: 'Tilt Right',
      tiltUp: 'Tilt Up',
      tiltDown: 'Tilt Down',
      resetTilt: 'Reset tilt',
      adjustmentsTitle: 'Adjustments',
      brightness: 'Brightness',
      contrast: 'Contrast',
      saturation: 'Saturation',
      sharpness: 'Sharpness',
      resetAdjustments: 'Reset all',
      showOriginal: 'Show Original',
      exportTitle: 'Export',
      saveSize: 'Save size',
      outputDimensions: 'Output size',
      format: 'Format',
      saveButton: 'Save Image',
      saving: 'Rendering full resolution...',
      sendToTitle: 'Continue with this file in',
      emptyTitle: 'No image or PDF loaded',
      emptyDesc: 'Drop an image or PDF above to edit, remove watermarks, reorder pages, crop, and export.',
      eraser: 'Eraser',
      eraserDone: 'Done Erasing',
      eraserSize: 'Eraser size',
      eraserMode: 'Erase fill',
      eraserAuto: 'Auto Match',
      eraserWhite: 'White',
      eraserTransparent: 'Transparent',
      eraserClear: 'Clear erases',
      eraserHint: 'Drag the eraser over any text, mark, or object to erase it',
    },
    pdfEditor: {
      pagesTitle: 'PDF Pages',
      addPages: 'Add PDF / Images',
      duplicatePage: 'Duplicate page',
      deletePage: 'Delete page',
      moveEarlier: 'Move earlier',
      moveLater: 'Move later',
      toolView: 'Move / View',
      toolCrop: 'Crop',
      toolEraser: 'Eraser',
      toolEraseWatermark: 'Erase Watermark Box',
      toolWhiteout: 'Whiteout',
      toolText: 'Add Text',
      toolHighlight: 'Highlight',
      toolDraw: 'Draw / Sign',
      undoAnnotation: 'Undo Mark',
      clearAnnotations: 'Clear Marks',
      applyRotationAll: 'Rotate All Pages',
      applyCropAll: 'Apply Crop to All',
      applyToneAll: 'Apply Tone to All',
      hintEraser: 'Drag the eraser brush over any text, stamp, or mark on the page to remove it.',
      hintEraseWatermark: 'Drag a box over a watermark to clean it while keeping dark text.',
      hintWhiteout: 'Drag a box over unwanted content to cover it cleanly in white.',
      hintHighlight: 'Drag a box to highlight important clauses or text.',
      hintText: 'Click anywhere on the page to place text (drag placed text to reposition).',
      hintDraw: 'Draw signatures or freehand notes directly on the page.',
      watermarkTitle: 'Watermark Removal',
      watermarkAutoToggle: 'Auto remove embedded watermark',
      watermarkModeLabel: 'Watermark type',
      watermarkModeAll: 'All',
      watermarkModeGray: 'Gray / Text',
      watermarkModeColored: 'Colored Stamp',
      watermarkStrength: 'Removal strength',
      inkProtection: 'Protect dark text',
      applyWatermarkAll: 'Apply Watermark Removal to All Pages',
      drawWatermarkBox: 'Select Watermark Box',
      annotationsTitle: 'Text, Mask & Drawing',
      textInputLabel: 'Text to place',
      textPlaceholder: 'Type Arabic or English text...',
      fontSize: 'Text size',
      color: 'Color',
      penSize: 'Pen size',
      cleanScanBw: 'Clean B&W Document Scan',
      exportDpi: 'Export Quality (DPI)',
      savePdfButton: 'Save Edited PDF',
      savingPdf: 'Building edited PDF...',
      savePagePng: 'Save Current Page (PNG)',
      resetPage: 'Reset Page',
      sendToPdfToImages: 'PDF to Images',
    },
    enhance: {
      title: 'Enhance 2×',
      dropTitle: 'Drag & drop an image to enhance',
      dropSubtitle: '2× upscaling with AI auto-adjustments, denoise, and sharpening',
      changeImage: 'Replace image',
      controlsTitle: 'Enhancement Settings',
      upscaleFactor: 'Upscale Factor',
      upscaleBadge: '2× Resolution',
      aiSectionTitle: 'AI Auto Adjustments',
      aiPresetAuto: 'AI Auto',
      aiPresetVivid: 'Vivid Color',
      aiPresetPortrait: 'Portrait',
      aiPresetLowlight: 'Low Light',
      aiPresetDocument: 'Document',
      aiAnalyzeButton: 'AI Auto Adjust & Enhance 2×',
      aiAnalyzing: 'Analyzing image with AI...',
      aiResetTone: 'Reset adjustments',
      denoiseStrength: 'Denoise',
      sharpenStrength: 'Sharpening',
      brightness: 'Brightness',
      contrast: 'Contrast',
      saturation: 'Saturation',
      warmth: 'Warmth',
      enhanceButton: 'Enhance 2×',
      enhancing: 'Upscaling, denoising & sharpening...',
      beforeLabel: 'Before (Original)',
      afterLabel: 'After (2× Enhanced)',
      sliderHint: 'Drag the handle to compare before and after',
      originalSize: 'Original',
      enhancedSize: 'Enhanced 2×',
      downloadFormat: 'Output format',
      downloadButton: 'Download Enhanced Image',
      emptyTitle: 'No image loaded',
      emptyDesc: 'Drop a photo above to run AI auto-adjustments and 2× upscaling.',
      readyPrompt: 'Choose an AI auto-adjustment preset or tune sliders manually.',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      zoomFit: 'Reset zoom',
      panHint: 'Left-drag to move image · Drag center handle to compare',
    },
    translate: {
      title: 'Document Translate',
      subtitle: 'Translate image files and PDF documents between Arabic and English',
      dropTitle: 'Drag & drop an image or PDF document',
      dropSubtitle: 'Supports PDF, JPG, PNG, WEBP, BMP, GIF',
      changeFile: 'Replace document',
      sourceAuto: 'Auto Detect',
      arabic: 'Arabic',
      english: 'English',
      swapLanguages: 'Swap languages',
      toneLabel: 'Style',
      toneNatural: 'Natural',
      toneFormal: 'Formal',
      toneConcise: 'Concise',
      pageRange: 'PDF Pages',
      pageRangePlaceholder: 'e.g. 1-3, 5 (empty for all)',
      pageRangeHint: 'Leave blank for all pages or enter ranges like 1-3, 5',
      pageRangeError: 'Invalid page range. Use numbers between 1 and',
      selectedPages: 'pages selected',
      translateButton: 'Translate Document',
      translating: 'Translating document...',
      translatingPage: 'Translating page',
      loadingFile: 'Loading document...',
      copyTranslation: 'Copy',
      copied: 'Copied',
      downloadTxt: 'Save .txt',
      downloadPdf: 'Download PDF',
      detectedLabel: 'Detected',
      originalDocument: 'Original Document',
      translatedDocument: 'Translated Document',
      emptyTitle: 'No document loaded',
      emptyDesc: 'Upload an image or PDF document to translate its content between Arabic and English.',
      readyToTranslate: 'Select target language and click Translate Document.',
      noTextFound: 'No readable text was found on this page.',
    },
    settings: {
      title: 'Settings',
      languageLabel: 'Language · اللغة',
      arabicTitle: 'العربية',
      arabicDesc: 'Right-to-left interface',
      englishTitle: 'English',
      englishDesc: 'Left-to-right interface',
      appearanceLabel: 'Appearance',
      themeDark: 'Dark',
      themeLight: 'Light',
      themeSystem: 'System',
      exportDefaultsTitle: 'Export Preferences',
      jpegQuality: 'Default JPG / WEBP quality',
      jpegQualityHint: 'Applied when saving compressed images in Editor, Enhance, and PDF exports.',
      resetDefaults: 'Reset defaults',
      savedNote: 'Preferences are saved automatically in your browser.',
      geminiKeyTitle: 'Gemini API Key',
      geminiKeyDesc: 'Required for Document Translation and AI Auto Adjustments. Stored only in your browser localStorage.',
      geminiKeyPlaceholder: 'Paste your Gemini API key (AIza...)',
      saveKey: 'Save key',
      removeKey: 'Remove key',
      keySavedStatus: 'Key saved',
      noKeyStatus: 'No key',
      showKey: 'Show key',
      hideKey: 'Hide key',
    },
  },
  ar: {
    appTitle: 'محوّل برو',
    nav: {
      imagesToPdf: 'صور إلى PDF',
      pdfToImages: 'PDF إلى صور',
      editor: 'المحرر',
      enhance: 'رفع الجودة',
      translate: 'ترجمة',
      settings: 'الإعدادات',
    },
    common: {
      dropOrClick: 'أو اضغط لاختيار ملف من جهازك',
      supportedImages: 'يدعم JPG و PNG و WEBP و BMP و GIF',
      supportedPdf: 'يدعم ملفات PDF',
      remove: 'حذف',
      clearAll: 'مسح الكل',
      download: 'تنزيل',
      processing: 'جاري المعالجة...',
      cancel: 'إلغاء',
      apply: 'تطبيق',
      reset: 'إعادة ضبط',
      resetToDefault: 'إعادة للإعداد الافتراضي',
      pages: 'صفحة',
      page: 'صفحة',
      pixels: 'بكسل',
      mb: 'م.ب',
      kb: 'ك.ب',
      errorInvalidFile: 'صيغة الملف غير مدعومة.',
      missingApiKeyError: 'لم يتم العثور على مفتاح Gemini API. يُرجى فتح الإعدادات وإضافة المفتاح لتشغيل ميزات الذكاء الاصطناعي.',
      openSettings: 'فتح الإعدادات',
      clearPageFile: 'حذف الملف من هذه الصفحة فقط',
      noFileOnPage: 'لا يوجد ملف محمّل في هذه الصفحة',
      undo: 'تراجع',
      wheelZoomHint: 'بكرة الماوس للتكبير والتصغير',
      panZoomHint: 'اسحب بزر الماوس الأيسر لتحريك الصفحة · البكرة للتكبير',
    },
    imagesToPdf: {
      title: 'صور إلى PDF',
      subtitle: 'ادمج ورتّب عدة صور في مستند PDF واحد',
      dropTitle: 'اسحب الصور وأفلتها هنا',
      dropSubtitle: 'أو اضغط لاختيار ملفات JPG أو PNG أو WEBP أو BMP أو GIF',
      addMore: 'إضافة صور',
      dragHint: 'اسحب الصور المصغرة لإعادة ترتيب الصفحات',
      optionsTitle: 'خيارات PDF',
      pageSize: 'حجم الصفحة',
      pageSizeFit: 'ملاءمة الصورة',
      orientation: 'الاتجاه',
      orientationAuto: 'تلقائي',
      orientationPortrait: 'عمودي',
      orientationLandscape: 'أفقي',
      margins: 'الهوامش',
      marginNone: 'بدون',
      marginSmall: 'صغيرة',
      marginMedium: 'متوسطة',
      marginLarge: 'كبيرة',
      convertButton: 'تحويل إلى PDF',
      converting: 'جاري إنشاء ملف PDF...',
      emptyTitle: 'لم يتم إضافة صور بعد',
      emptyDesc: 'أسقط الصور أعلاه لترتيب الصفحات وتصدير ملف PDF.',
      moveLeft: 'تقديم',
      moveRight: 'تأخير',
      imagesCount: 'صورة',
    },
    pdfToImages: {
      title: 'PDF إلى صور',
      dropTitle: 'اسحب ملف PDF وأفلته هنا',
      dropSubtitle: 'أو اضغط لاختيار ملف من جهازك',
      exportOptions: 'خيارات التصدير',
      format: 'الصيغة',
      dpi: 'الدقة (DPI)',
      pageRange: 'الصفحات',
      pageRangePlaceholder: 'مثال: 1-3, 5 (اتركه فارغاً للكل)',
      pageRangeAll: 'الكل',
      pageRangeHint: 'اتركه فارغاً لتصدير كل الصفحات أو حدد نطاقاً مثل 1-3, 5',
      pageRangeError: 'نطاق الصفحات غير صحيح. استخدم أرقاماً بين 1 و',
      exportButton: 'تصدير الصور (ZIP)',
      exporting: 'جاري تصدير وضغط الصفحات...',
      loadingPdf: 'جاري قراءة صفحات PDF...',
      selectedPagesCount: 'صفحة محددة',
      emptyTitle: 'لم يتم تحميل ملف PDF',
      emptyDesc: 'اسحب ملف PDF أعلاه لمعاينة الصفحات وتصديرها بدقة عالية.',
      previewLabel: 'معاينة الصفحة',
    },
    editor: {
      title: 'محرر الصور وملفات PDF',
      dropTitle: 'اسحب صورة أو ملف PDF وأفلته للتعديل',
      dropSubtitle: 'يدعم PDF و JPG و PNG و WEBP و BMP و GIF',
      changeImage: 'تغيير الصورة أو ملف PDF',
      transformTitle: 'التحويل والقص',
      rotateLeft: 'تدوير لليسار',
      rotateRight: 'تدوير لليمين',
      flipH: 'قلب أفقي',
      flipV: 'قلب عمودي',
      crop: 'قص',
      applyCrop: 'تطبيق القص',
      cancelCrop: 'إلغاء',
      resetCrop: 'إلغاء القص السابق',
      cropHint: 'اسحب على الصورة أو حرّك الزوايا لتحديد منطقة القص',
      tiltTitle: 'إمالة الصورة والمنظور',
      tiltAngle: 'زاوية الميل (يمين / يسار)',
      tiltHorizontal: 'إمالة أفقية (يمين / يسار)',
      tiltVertical: 'إمالة عمودية (أعلى / أسفل)',
      tiltLeft: 'إمالة لليسار',
      tiltRight: 'إمالة لليمين',
      tiltUp: 'إمالة للأعلى',
      tiltDown: 'إمالة للأسفل',
      resetTilt: 'إعادة ضبط الإمالة',
      adjustmentsTitle: 'الضبط والتحسين',
      brightness: 'السطوع',
      contrast: 'التباين',
      saturation: 'التشبع',
      sharpness: 'الحدة',
      resetAdjustments: 'إعادة ضبط الكل',
      showOriginal: 'عرض الأصل',
      exportTitle: 'الحفظ والتصدير',
      saveSize: 'حجم الحفظ',
      outputDimensions: 'الأبعاد النهائية',
      format: 'الصيغة',
      saveButton: 'حفظ الصورة',
      saving: 'جاري المعالجة بالدقة الكاملة...',
      sendToTitle: 'متابعة استخدام الملف في',
      emptyTitle: 'لم يتم تحميل صورة أو ملف PDF',
      emptyDesc: 'اسحب صورة أو ملف PDF أعلاه للتدوير والقص وحذف العلامة المائية وترتيب الصفحات والحفظ.',
      eraser: 'ممحاة',
      eraserDone: 'إنهاء المسح',
      eraserSize: 'حجم الممحاة',
      eraserMode: 'نمط المسح',
      eraserAuto: 'تلقائي (لون الخلفية)',
      eraserWhite: 'أبيض',
      eraserTransparent: 'شفاف',
      eraserClear: 'مسح آثار الممحاة',
      eraserHint: 'اسحب الممحاة فوق أي نص أو علامة أو عنصر لمسحه وإزالته',
    },
    pdfEditor: {
      pagesTitle: 'صفحات PDF',
      addPages: 'إضافة صفحات (PDF / صور)',
      duplicatePage: 'تكرار الصفحة',
      deletePage: 'حذف الصفحة',
      moveEarlier: 'تقديم الصفحة',
      moveLater: 'تأخير الصفحة',
      toolView: 'تصفح / تحريك',
      toolCrop: 'قص الصفحة',
      toolEraser: 'ممحاة',
      toolEraseWatermark: 'مسح مربع علامة مائية',
      toolWhiteout: 'طمس بالأبيض',
      toolText: 'إضافة نص',
      toolHighlight: 'تظليل',
      toolDraw: 'توقيع / رسم',
      undoAnnotation: 'تراجع عن آخر علامة',
      clearAnnotations: 'مسح العلامات',
      applyRotationAll: 'تطبيق التدوير على الكل',
      applyCropAll: 'تطبيق القص على الكل',
      applyToneAll: 'تطبيق التحسين على الكل',
      hintEraser: 'اسحب الممحاة فوق أي نص أو ختم أو عنصر بالصفحة لمسحه وإزالته.',
      hintEraseWatermark: 'اسحب مربعاً فوق العلامة المائية لإزالتها مع الحفاظ على النص الداكن.',
      hintWhiteout: 'اسحب مربعاً لطمس أي نص أو جزء غير مرغوب فيه باللون الأبيض.',
      hintHighlight: 'اسحب مربعاً لتظليل الفقرات أو النصوص المهمة.',
      hintText: 'اضغط في أي مكان على الصفحة لإضافة النص، أو اسحب النص المكتوب لتحريكه.',
      hintDraw: 'ارسم التوقيع أو الملاحظات الحرة مباشرة على الصفحة.',
      watermarkTitle: 'حذف العلامة المائية',
      watermarkAutoToggle: 'حذف العلامة المائية المدمجة تلقائياً',
      watermarkModeLabel: 'نوع العلامة المائية',
      watermarkModeAll: 'الكل',
      watermarkModeGray: 'رمادية / نص',
      watermarkModeColored: 'ملونة / ختم',
      watermarkStrength: 'قوة حذف العلامة',
      inkProtection: 'حماية النص الأصلي',
      applyWatermarkAll: 'حذف العلامة المائية من جميع الصفحات',
      drawWatermarkBox: 'تحديد منطقة علامة مائية لمسحها',
      annotationsTitle: 'الكتابة والطمس والتوقيع',
      textInputLabel: 'النص المطلوب إضافته',
      textPlaceholder: 'اكتب النص بالعربية أو الإنجليزية...',
      fontSize: 'حجم الخط',
      color: 'اللون',
      penSize: 'سُمك القلم',
      cleanScanBw: 'تنقية المستند (أبيض وأسود)',
      exportDpi: 'جودة التصدير (DPI)',
      savePdfButton: 'حفظ ملف PDF المعدّل',
      savingPdf: 'جاري إنشاء ملف PDF المعدّل...',
      savePagePng: 'حفظ الصفحة الحالية (PNG)',
      resetPage: 'إعادة ضبط الصفحة',
      sendToPdfToImages: 'PDF إلى صور',
    },
    enhance: {
      title: 'رفع الجودة 2×',
      dropTitle: 'اسحب صورة وأفلتها لرفع الجودة',
      dropSubtitle: 'تكبير 2× مع تعديل تلقائي بالذكاء الاصطناعي وتقليل الضوضاء',
      changeImage: 'تغيير الصورة',
      controlsTitle: 'إعدادات التحسين',
      upscaleFactor: 'معامل التكبير',
      upscaleBadge: 'دقة مضاعفة 2×',
      aiSectionTitle: 'تعديل تلقائي بالذكاء الاصطناعي',
      aiPresetAuto: 'تلقائي ذكي',
      aiPresetVivid: 'ألوان حيوية',
      aiPresetPortrait: 'بورتريه',
      aiPresetLowlight: 'إضاءة ضعيفة',
      aiPresetDocument: 'مستندات',
      aiAnalyzeButton: 'تعديل تلقائي ورفع الجودة 2×',
      aiAnalyzing: 'جاري تحليل الصورة بالذكاء الاصطناعي...',
      aiResetTone: 'إعادة ضبط القيم',
      denoiseStrength: 'تقليل الضوضاء',
      sharpenStrength: 'الحدة',
      brightness: 'السطوع',
      contrast: 'التباين',
      saturation: 'التشبع',
      warmth: 'الدفء اللوني',
      enhanceButton: 'رفع الجودة 2×',
      enhancing: 'جاري التكبير وتقليل الضوضاء وتحسين الحدة...',
      beforeLabel: 'قبل (الأصلية)',
      afterLabel: 'بعد (جودة 2×)',
      sliderHint: 'اسحب الفاصل للمقارنة بين قبل وبعد',
      originalSize: 'الأصلية',
      enhancedSize: 'المحسّنة 2×',
      downloadFormat: 'صيغة الحفظ',
      downloadButton: 'تنزيل الصورة المحسّنة',
      emptyTitle: 'لم يتم تحميل صورة',
      emptyDesc: 'اسحب صورة أعلاه لتشغيل التعديل التلقائي بالذكاء الاصطناعي وتكبيرها 2×.',
      readyPrompt: 'اختر وضع التعديل التلقائي بالذكاء الاصطناعي أو اضبط القيم يدوياً.',
      zoomIn: 'تكبير',
      zoomOut: 'تصغير',
      zoomFit: 'إعادة ضبط الحجم',
      panHint: 'اسحب بزر الماوس الأيسر للتحريك · اسحب الفاصل للمقارنة',
    },
    translate: {
      title: 'ترجمة المستندات',
      subtitle: 'ترجمة ملفات الصور ومستندات PDF بين العربية والإنجليزية',
      dropTitle: 'اسحب ملف صورة أو ملف PDF وأفلته هنا',
      dropSubtitle: 'يدعم PDF و JPG و PNG و WEBP و BMP و GIF',
      changeFile: 'تغيير المستند',
      sourceAuto: 'كشف تلقائي',
      arabic: 'العربية',
      english: 'الإنجليزية',
      swapLanguages: 'تبديل اللغات',
      toneLabel: 'الأسلوب',
      toneNatural: 'طبيعي',
      toneFormal: 'رسمي',
      toneConcise: 'مختصر',
      pageRange: 'صفحات PDF',
      pageRangePlaceholder: 'مثال: 1-3, 5 (اتركه فارغاً للكل)',
      pageRangeHint: 'اتركه فارغاً لترجمة كل الصفحات أو حدد نطاقاً مثل 1-3, 5',
      pageRangeError: 'نطاق الصفحات غير صحيح. استخدم أرقاماً بين 1 و',
      selectedPages: 'صفحة محددة',
      translateButton: 'ترجمة المستند',
      translating: 'جاري ترجمة المستند...',
      translatingPage: 'جاري ترجمة صفحة',
      loadingFile: 'جاري تحميل المستند...',
      copyTranslation: 'نسخ',
      copied: 'تم النسخ',
      downloadTxt: 'حفظ .txt',
      downloadPdf: 'تنزيل PDF',
      detectedLabel: 'اللغة المكتشفة',
      originalDocument: 'المستند الأصلي',
      translatedDocument: 'المستند المترجم',
      emptyTitle: 'لم يتم تحميل مستند',
      emptyDesc: 'ارفع ملف صورة أو ملف PDF لترجمة محتواه بين العربية والإنجليزية.',
      readyToTranslate: 'اختر اللغة المطلوبة واضغط على ترجمة المستند.',
      noTextFound: 'لم يتم العثور على نص مقروء في هذه الصفحة.',
    },
    settings: {
      title: 'الإعدادات',
      languageLabel: 'اللغة · Language',
      arabicTitle: 'العربية',
      arabicDesc: 'واجهة من اليمين إلى اليسار',
      englishTitle: 'English',
      englishDesc: 'Left-to-right interface',
      appearanceLabel: 'المظهر',
      themeDark: 'داكن',
      themeLight: 'فاتح',
      themeSystem: 'حسب النظام',
      exportDefaultsTitle: 'تفضيلات التصدير',
      jpegQuality: 'جودة JPG / WEBP الافتراضية',
      jpegQualityHint: 'تُطبق عند حفظ الصور المضغوطة في المحرر ورفع الجودة وتصدير PDF.',
      resetDefaults: 'استعادة الافتراضي',
      savedNote: 'يتم حفظ التفضيلات تلقائياً في المتصفح.',
      geminiKeyTitle: 'مفتاح Gemini API',
      geminiKeyDesc: 'مطلوب لتشغيل ترجمة المستندات والتعديل التلقائي بالذكاء الاصطناعي. يُحفظ محلياً في متصفحك فقط.',
      geminiKeyPlaceholder: 'الصق مفتاح Gemini API هنا (AIza...)',
      saveKey: 'حفظ المفتاح',
      removeKey: 'حذف المفتاح',
      keySavedStatus: 'تم حفظ المفتاح',
      noKeyStatus: 'لا يوجد مفتاح',
      showKey: 'إظهار المفتاح',
      hideKey: 'إخفاء المفتاح',
    },
  },
};
