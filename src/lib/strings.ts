/**
 * All customer-facing copy in one module — Brand Book §3.6 voice & tone.
 *
 * Confident, not boastful. Warm, not cutesy. Precise, not jargon-heavy.
 * Sentence case everywhere. No emojis. Master tailors, never vendors.
 */

export const strings = {
  brand: {
    name: "draep",
    tagline: "Measured for you.",
  },

  landing: {
    heroHeadlinePre: "Your blouse,",
    heroHeadlineHighlight: "measured", // single orange highlight word
    heroHeadlinePost: "for you.",
    heroSubline: "Perfect fit · at-home Style Captain · transparent pricing",
    primaryCta: "Design your blouse",
    resumeCta: "Resume your design",
    startOver: "Start over",
    howTitle: "How it works",
    how1Title: "Design",
    how1Body: "Pick your cut, neck, and fit on the phone — every option shown on your blouse.",
    how2Title: "Home visit",
    how2Body: "Your Style Captain arrives in a 3-hour slot you choose and measures once.",
    how3Title: "Delivery & trials",
    how3Body: "Stitched, delivered, and trialed at home — fixes included.",
    rateTeaserTitle: "Transparent pricing",
    rateTeaserBody: "Every choice shows its price before you commit. No surprises on delivery.",
    serviceAreaTitle: "Now serving",
    serviceAreaBody: "Harlur · HSR Layout · Sarjapur · Kasavanahalli",
  },

  tape: {
    back: "Back",
    counter: (current: number, total: number) => `${current}/${total}`,
  },

  style: {
    heading: "Choose from our library",
    topHeading: "Share your design preference",
    subheading: "Upload a photo or pick from our library below.",
    uploadCta: "Upload your design",
    buildCta: "Build from scratch",
    or: "or",
    libraryHeading: "Choose from our library",
    librarySubheading: "Handpicked designs — tap any to make it yours.",
    filterAll: "All",
    loadingLibrary: "Loading the library…",
    loadingMore: "Loading more designs…",
    loadError: "Couldn't load designs. Pull down to retry.",
    emptyLibrary: "No designs match those filters yet.",
    detailLoading: "Loading this design…",
    detailError: "Couldn't load this design. Please try again.",
    designBy: "Worn by",
    alsoKnownFor: "Famous for",
    pieces: "pieces",
    designIncludes: "Design includes",
    startFromThis: "Draft this design",
    drafting: "Drafting…",
    drafted: "Open in review",
    fromPrice: (n: number) => `₹${n.toLocaleString("en-IN")}`,
  },

  preview: {
    flipToFront: "Front view",
    flipToBack: "Back view",
    label: (description: string) => `Blouse preview: ${description}`,
  },

  priceBar: {
    total: "Total",
    inclAddons: "incl. add-ons",
    included: "Included",
    breakdownTitle: "Price breakdown",
    base: "Base stitching",
    close: "Close",
  },

  categories: {
    blouse_cut: "Blouse cut",
    blouse_length: "Blouse length",
    front_neck: "Front neck cut",
    back_cut: "Back cut",
    tying: "Tying mechanism",
    shoulder: "Shoulder",
    sleeve: "Sleeve style",
    neck_side: "Neck side",
  },

  fitScreen: {
    shoulderHeading: "Shoulder",
    sleeveHeading: "Sleeve style",
    neckSideHeading: "Neck side",
  },

  addonSection: {
    materialHeading: "Material add-ons",
    styleHeading: "Style it up",
    defaultCaption: "Off by default — pick what you like.",
    sharedCaption: "Also editable on the add-ons screen.",
  },

  review: {
    title: "Review your blouse",
    structureGroup: "Structure",
    fitGroup: "Fit",
    addOnsGroup: "Add-ons",
    noAddOns: "None",
    continue: "Continue",
    breakdownTitle: "Price breakdown",
    total: "Total payable",
    done: "Done",
    editCta: "Edit",
  },

  contact: {
    title: "Where should we visit?",
    phoneLabel: "Phone number",
    nameLabel: "Full name",
    address1Label: "Address line 1",
    address2Label: "Address line 2 (optional)",
    pincodeLabel: "Pincode",
    mapLabel: "Set your location on the map",
    useMyLocation: "Use my location",
    outOfAreaTitle: "We're not in your area yet",
    outOfAreaBody:
      "Leave your phone number and we'll text the day Draep reaches you.",
    waitlistCta: "Notify me",
    continue: "Continue to scheduling",
    validation: {
      phone: "Enter a valid 10-digit mobile number",
      name: "Enter your full name",
      address1: "Address line 1 is required",
      pincode: "Enter a valid 6-digit pincode",
      pin: "Drag the pin to your address",
    },
  },

  schedule: {
    title: "Pick your home-visit slot",
    body: "Your Style Captain will arrive at the time you pick below. You can change this later if your plans shift.",
    confirmSlot: "Continue to payment",
    changeSlot: "Change slot",
    keepSlot: "Keep my slot",
    bookedHeading: "Your visit is scheduled",
    // Draft-hold state — time picked, captain assigned at payment.
    heldHeading: "Your visit time is held",
    heldCaption: "We'll match you with a style captain when you complete payment.",
    continueCta: "Continue to payment",
    // No bookable slot for the order's address/window (captain coverage).
    noSlotsAvailable: "No slots available, we will notify you when they open up.",
  },

  serviceability: {
    // Saved address sits outside the current service area — shown after the
    // save succeeds (saving is never blocked).
    notServiceableYet: "Not serviceable here yet",
  },

  pay: {
    title: "Pay for your blouse",
    summary: "Order summary",
    items: (n: number) => `${n} item${n === 1 ? "" : "s"}`,
    payCta: (amount: number) => `Pay ₹${amount} via UPI`,
    processing: "Redirecting to secure payment…",
    failureTitle: "Payment failed",
    failureBody: "No money was taken. Try again whenever you're ready.",
    retry: "Try again",
    // Checkout blocked because the held slot was claimed elsewhere.
    slotLostCta: "Pick a new time",
  },

  confirmed: {
    title: "Booking confirmed",
    body: "Your payment is confirmed and your visit is booked. We'll see you soon!",
    orderId: "Order ID",
    summaryTitle: "What happens next",
    captainLine: (date: string, window: string) =>
      `Your Style Captain will arrive ${date}, ${window}.`,
    measureLine: "Measured once, remembered forever — your fit is saved for next time.",
    deliveryLine: "Stitched, delivered, trialed at home. Fixes are on us.",
    downloadCalendar: "Add to calendar",
  },

  /** Bottom tab labels on /app (Explore / Create / Profile). */
  appTabs: {
    explore: "Explore",
    create: "Create",
    profile: "Profile",
    navLabel: "App sections",
  },

  /** Mid-flow login gate (bottom sheet) — phone+OTP to continue an action.
   *  Callers can override title/message for their surface (LoginGateSheet
   *  props). The name+gender collection itself lives in the app-wide
   *  ProfileCompletionGate (dashboard.* profile strings). */
  loginGate: {
    title: "Login to generate",
    message: "Verify your phone number once — it keeps your design and orders safe.",
  },

  /** "Order Now" on the library design detail sheet (Explore tab). */
  libraryOrder: {
    cta: "Order now",
    busy: "Placing order…",
    error: "Couldn't place the order — please try again.",
    orderGateTitle: "Login to order",
    tryOnGateTitle: "Login to try it on",
    previewSheetTitle: "Review your selection",
    previewLoading: "Loading selections…",
    previewError: "Couldn't load the design — please try again.",
    previewRetry: "Retry",
  },

  /** Add-to-existing choice sheet (shown on order confirm when open orders exist). */
  existingOrders: {
    sheetTitle: "You have open orders",
    sheetCaption: "Add this design to an open order — the measurement captain visits once for everything.",
    addCta: "Add to this order",
    addBusy: "Adding…",
    createNewCta: "Create new order",
    createNewBusy: "Creating…",
    visitBooked: "Visit booked",
    visitBookedAt: (when: string) => `Visit booked · ${when}`,
    visitNotBooked: "Visit not booked yet",
    addError: "Couldn't add to that order — please try again.",
  },

  /** Browse filters on the library page (upfront chips + All-filters sheet). */
  libraryFilters: {
    occasions: "Occasions",
    bodyTypes: "Body Types",
    celebrity: "Celebrity",
    allFilters: "All filters",
    sheetTitle: "Filters",
    occasionSection: "Occasion",
    bodyTypeSection: "Body type",
    celebritySection: "Celebrity",
    catalogueSection: "Style catalogue",
    addonsSection: "Add-ons",
    apply: (n: number) => (n > 0 ? `Apply (${n})` : "Apply"),
    reset: "Reset",
    clearAll: "Clear all",
    anyVariation: (name: string) => `Any ${name}`,
    noMatches: "No designs match these filters",
    noMatchesHint: "Try removing a filter or two",
    clearFilters: "Clear filters",
    loadError: "Couldn't load filters — try again.",
  },

  dashboard: {
    title: "Your account",
    greeting: (name: string | null) => (name ? `Hi, ${name}` : "Welcome back"),
    loginTitle: "Welcome to the Stitch Club",
    loginTagline: "Paint the world the way you want.",
    phoneLabel: "Phone number",
    sendCode: "Send code",
    verify: "Verify",
    resendCode: "Resend code",
    resendCodeIn: (seconds: number) => `Resend code in ${seconds}s`,
    codeResent: "We've sent you a new code.",
    useDifferentNumber: "Use a different number",
    demoHint: "Demo mode: any phone works with code 1221.",
    loginError: "Could not verify. Please try again.",
    profileTitle: "One last stitch",
    profileBody: "Tell us your name and gender — your orders and fittings will know it's you.",
    profileBodyName: "Tell us your name — your orders and fittings will know it's you.",
    profileBodyGender: "Tell us your gender — your orders and fittings will know it's you.",
    nameLabel: "Your name",
    namePlaceholder: "What should we call you?",
    genderLabel: "Gender",
    genderMale: "Male",
    genderFemale: "Female",
    genderOther: "Other",
    profileSubmit: "Continue",
    profileError: "Could not save your details. Please try again.",
    activeDraft: "You have a design in progress",
    continueDesign: "Continue designing",
    ordersTitle: "Your orders",
    empty: "No orders yet — your first blouse is one tap away.",
    startDesign: "Start designing",
    loadError: "Could not load your orders.",
    retry: "Retry",
    logout: "Sign out",
    account: "Account",
  },

  account: {
    title: "Your account",
    edit: "Edit",
    editName: "Edit name",
    save: "Save",
    cancel: "Cancel",
    phoneLabel: "Phone",
    memberSince: (since: string) => `Stitch Club member since ${since}`,
    nameSaved: "Name updated.",
    nameError: "Could not save your name. Please try again.",
    addressesTitle: "Addresses",
    addressesHint: "Where your Style Captain can visit you.",
    addAddress: "Add address",
    addAddressTitle: "New address",
    searchLabel: "Search address",
    searchHint: "type like Google Maps",
    searchPlaceholder: "e.g. 5th Avenue, HSR Layout, Bangalore",
    searching: "Searching…",
    locating: "Finding your location…",
    expandMap: "Expand map",
    shrinkMap: "Shrink map",
    // ─── Two-step flow: pin first, then confirm the prefilled address ──────
    stepPin: "Pin location",
    stepDetails: "Address details",
    continueCta: "Continue",
    pinFirstHint: "Search or drop a pin on the map to continue.",
    backToMap: "Back to map",
    pinFrozenNote: "Moved the pin? The address below stays as entered — edit it directly if needed.",
    prefillFailedNote: "Couldn't auto-fill the address from the pin — please enter it below.",
    line1Label: "Address line 1",
    line1Placeholder: "House no, building, street",
    line2Label: "Address line 2",
    line2Placeholder: "Area, landmark (optional)",
    cityLabel: "City",
    stateLabel: "State",
    pincodeLabel: "Pincode",
    saveAddress: "Save address",
    emptyTitle: "No addresses yet",
    emptyBody: "Add one so your Style Captain knows where to visit.",
    loadError: "Could not load your addresses.",
    retry: "Retry",
    saveError: "Could not save this address. Please try again.",
    remove: "Remove",
    removeConfirm: "Remove this address?",
    removeConfirmBody: "Your Style Captain won't visit here anymore.",
    keep: "Keep",
    removeError: "Could not remove this address. Please try again.",
    signOut: "Sign out",
  },

  orderDetail: {
    title: "Order",
    loadingSr: "Loading your order…",
    back: "Your orders",
    support: "Support",
    fulfillmentLabel: "Fulfilment status",
    paymentLabel: "Payment status",
    fulfillmentShort: "Fulfilment",
    paymentShort: "Payment",
    visitTitle: "Home visit",
    addressTitle: "Visit address",
    visitStatusLabel: "Visit status",
    captainLabel: "Style captain",
    captainUnassigned: "To be assigned",
    completedLabel: "Completed",
    notesLabel: "Notes",
    selectionsTitle: "Your selections",
    addonsTitle: "Add-ons",
    basePrice: "Base price",
    garmentTotal: "Garment total",
    noteTitle: "Your note",
    noteAddCta: "Add a note",
    noteEditCta: "Edit",
    noteSheetTitle: "Your note",
    notePlaceholder:
      "Anything your style captain should know — fit preferences, occasion, styling ideas…",
    noteSave: "Save note",
    noteError: "Couldn't save your note. Please try again.",
    selectionsEditCta: "Edit selections",
    selectionsCloseCta: "Close selections",
    inspirationTitle: "Design inspiration",
    inspirationTailorNote:
      "These inspiration photos are sent to your tailor along with your design.",
    inspirationAddCta: "Add photo",
    inspirationUploading: "Uploading…",
    inspirationEmpty: "No inspiration photos yet.",
    inspirationError: "Couldn't upload. Please try again.",
    summaryTitle: "Payment summary",
    total: "Order total",
    paid: "Paid",
    balanceDue: "To be paid",
    // ─── Engine-discount grouping (payment summary) ────────────────────────
    // coupons/sales render as one row per code + one panel per garment hit
    totalAfterDiscount: "Total after discount",
    priceBeforeDiscount: "Price before discount",
    entireOrderTarget: "Your entire order",
    // a sale row whose label is missing (sales have no code to show)
    saleLabelFallback: "Offer",
    // ─── Coupon box (draft only) ───────────────────────────────────────────
    promoTitle: "Coupon",
    promoPlaceholder: "Enter code",
    promoApplyCta: "Apply",
    promoApplying: "Applying…",
    // apply/remove is followed by a totals refresh; this spans BOTH —
    // the confirmation below must land WITH the adjusted payment summary
    promoUpdating: "Updating order total…",
    promoApplied: (code: string) => `${code} applied`,
    // why a typed code was refused — the reason comes from promoNudge()
    promoNotApplicable: (code: string, reason: string) =>
      `${code} can't be applied — ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`,
    promoRemoveCta: "Remove",
    promoRemoving: "Removing…",
    promoGenericError: "Couldn't apply the coupon. Please try again.",
    // Reason → nudge copy; gap/missing interpolate the engine's payloads.
    promoReason: {
      invalid_code: "That code doesn't exist. Check the spelling?",
      not_started: "This offer hasn't started yet.",
      expired: "This offer has expired.",
      inactive: "This offer is currently paused.",
      disabled: "Offers are temporarily disabled.",
      min_subtotal: (gap: string) => `Add ${gap} more to your order to unlock this coupon.`,
      area: "This offer isn't available in your area.",
      missing_requirement: (slugs: string) =>
        `Add ${slugs} to your order to unlock this coupon.`,
      no_target: "This coupon doesn't apply to anything in your order.",
      superseded: "A better offer is already applied to this order.",
      limit_reached: "This offer has been fully claimed.",
      payment_method: "This coupon is only valid on prepaid (online) payments.",
      first_order_only: "This coupon is only for a customer's first order.",
    } as Record<string, string | ((arg: string) => string)>,
    // ─── Sale banner (live auto-applied sales) ────────────────────────────
    saleBadge: "Offer",
    saleEnds: (when: string) => `Ends ${when}`,
    paymentsTitle: "Payments",
    refund: "Refund",
    paymentMethod: (method: string | null) =>
      method ? method.replace(/_/g, " ").toUpperCase() : "Payment",
    viewInvoice: "View invoice",
    continueDraft: "Continue designing",
    changeAddress: "Change",
    // Shown on the deliver-to card while the order detail refetches after
    // an address pick (attach succeeds fast; the detail is the slow part).
    updatingAddress: "Updating your address…",
    addNewAddress: "Add new address",
    selecting: "Saving…",
    continueCta: "Continue",
    addAddressCta: "Add delivery address",
    // Bottom-bar CTA ladder (priority order): address → slot → booking
    selectAddressCta: "Select Address",
    selectSlotCta: "Select Slot",
    confirmBookingCta: "Confirm Booking",
    exploreMoreCta: "Explore More Designs",
    payBalanceCta: (amount: string) => `Pay ${amount} Balance`,
    // Prominent card above the CTA once COD is confirmed or the advance is paid
    bookingConfirmedTitle: "Booking confirmed",
    attachError: "Could not set the delivery address. Please try again.",
    addressPageTitle: "Delivery address",
    addressPageHint:
      "Saving adds it to your saved addresses and attaches it to this order.",
    backToOrder: "Back to order",
    pinNeeded: "Drop the map pin on your address before saving.",
    // Visit-slot sheet — Continue books the measurement visit
    slotSheetTitle: "Pick a visit slot",
    slotSheetHint:
      "Our style captain visits to take measurements. Pick a day and time that suits you.",
    slotToday: "Today",
    slotMorning: "Morning",
    slotAfternoon: "Afternoon",
    slotEvening: "Evening",
    slotNoneDay: "No slots left on this day — pick another.",
    slotSelect: "Select",
    slotLoadError: "Could not load available times.",
    slotRetry: "Try again",
    slotBookError: "Could not book this slot. Please try again.",
    changeSlot: "Change slot",
    // Bottom-card slot row once the hold is a real booking (COD confirmed / paid)
    visitConfirmed: (time: string | null, captain: string | null) =>
      captain ? `Visit confirmed · ${time} · ${captain}` : `Visit confirmed · ${time}`,
    // COD orders / any order with the prepay discount still on offer: the
    // CTA pays the net amount (total minus the discount, minus any live
    // legacy COD fee), composed around a struck-through gross amount, so
    // the copy lives here while the strike renders as markup on the page.
    payAdvancePrefix: "Pay",
    payAdvanceSuffix: "Online",
    saveTag: (amount: string) => `Save ${amount}`,
    // Garments stay editable until the visit concludes — remove one below.
    removeGarmentCta: "Remove garment",
    removeGarmentError: "Could not remove the garment. Please try again.",
    removeGarmentConfirm:
      "Remove this garment from the order? If you've already paid, it adjusts against your total or is refunded at delivery.",
    // Over-collected: a paid order shrank below what was captured. The
    // gap is never auto-refunded — it lands as cash back at delivery.
    overpaidNote: (amount: string) =>
      `${amount} will be refunded at delivery if you don't add more designs.`,
    payInitError: "Could not start the payment. Please try again.",
    loadError: "Could not load this order.",
    notFound: "Order not found.",
    retry: "Try again",
  },

  payChoice: {
    // Sheet opened by the order-page Pay button
    title: "How would you like to pay?",
    onlineLabel: "UPI · Credit Card · Wallet · Netbanking · Bank Transfer",
    onlineTag: (amount: string) => `Save ${amount}`,
    onlineCaption: "Pay online now — the discount is applied instantly.",
    codLabel: "Cash on Delivery",
    codTag: "Pay at doorstep",
    codCaption: "Pay the full amount in cash at delivery.",
    codError: "Could not switch to Cash on Delivery. Please try again.",
  },

  errors: {
    generic: "Something went wrong. Please try again.",
  },

  payConfirm: {
    // Post-Cashfree loading page (order-page "Pay ₹X to Book")
    eyebrow: "Payment",
    checkingTitle: "Confirming your payment",
    checkingBody:
      "We're checking with the payment gateway. This usually takes a few seconds — please keep this page open.",
    successEyebrow: "Payment received",
    successTitle: "Order confirmed",
    successBody:
      "Your payment went through and your home visit is booked. Taking you to your order…",
    viewOrder: "View order",
    failedEyebrow: "Payment pending",
    failedTitle: "We couldn't confirm your payment",
    failedBody:
      "If money was debited, it will reflect on your order shortly. You can also go back and try again.",
    backToOrder: "Back to order",
  },

  tryOn: {
    // CTA on the design detail bottom sheet
    cta: "Try it on",
    // Picker stage
    sheetTitle: "Try it on",
    creativeTitle: "See it on you",
    creativeBody:
      "Upload a clear, well-lit photo of yourself and our AI will drape this design on you in seconds.",
    howHeading: "How it works",
    step1Title: "Pick the design",
    step1Body: "We start from this blouse — exact cut, colour and detail.",
    step2Title: "Share a photo",
    step2Body: "Upload or take a clear, front-facing photo.",
    step3Title: "See it on you",
    step3Body: "Our AI stitches it onto your photo in a few seconds.",
    uploadCta: "Upload photo",
    captureCta: "Take a photo",
    photoTip: "Stand against a plain background · full torso in frame",
    // Camera stage (in-sheet getUserMedia viewfinder)
    shutterLabel: "Take photo",
    cameraCancel: "Cancel",
    cameraDenied: "Camera access was blocked. Allow it in your browser settings and try again.",
    cameraUnsupported: "Camera isn't available here — you can upload a photo instead.",
    cameraRetry: "Try again",
    cameraUseUpload: "Upload instead",
    // Loading stage
    loadingTitle: "Stitching it on you…",
    loadingBody: "Our AI is matching the fit and fabric to your photo.",
    // Result stage
    resultTitle: "Here's you in this design",
    resultTip: "This is an AI preview — your master tailor will perfect the real fit.",
    done: "Done",
    // Sharing
    shareSave: "Save",
    shareWhatsapp: "WhatsApp",
    shareMore: "More",
    shareToast: "Image saved to your device",
    shareError: "Couldn't share — try long-pressing the image instead.",
    // Chat / refine
    chatPlaceholder: "Describe a change…",
    chatSend: "Apply",
    chatRefining: "Refining…",
    chatError: "Couldn't apply that. Try again.",
    suggestionsLabel: "Quick tweaks",
    // Errors
    errorTitle: "Couldn't generate that",
    errorRetry: "Try again",
  },

  // /app Explore redesign — four review variants (V1–V4) mounted behind the
  // ExplorePlayground switcher in components/explore. Voice follows Brand
  // Book §3.6: confident, warm, sentence case.
  explore: {
    // Shared
    designsCount: (n: number) => `${n} designs`,
    viewAll: "View all",
    fromPrice: (n: number) => `from ₹${n.toLocaleString("en-IN")}`,
    // V1 — Boutique Feed (marketplace home: search → garments → edits → grid)
    feedSearchPlaceholder: "Search designs, celebrities, occasions…",
    feedGarmentsTitle: "What will you stitch today?",
    feedEditsTitle: "Shop the edit",
    feedEditsSub: "Curated for where you're headed",
    feedClosetTitle: "Celebrity closet",
    feedClosetSub: "Recreate a look they wore",
    // V2 — Lookbook (editorial: featured carousel → edits → spotlights)
    lookbookEyebrow: "The Draep Atelier",
    lookbookHeadline: "Find the one.",
    lookbookSub: "Blouses, kurtis, sarees — cut to your measure.",
    lookbookEditsTitle: "The Edits",
    lookbookSpotlightTitle: "Worn by icons",
    lookbookSpotlightSub: "Celebrity looks, stitched for you",
    lookbookGridTitle: "Every design",
    lookbookCtaTitle: "Can't find it? Design it.",
    lookbookCtaBody: "Dial in every detail — our tailors cut it to your measure.",
    lookbookCtaButton: "Start designing",
    // V3 — Studio (creator-first: garments lead, library supports)
    studioEyebrow: "The studio",
    studioHeadline: "What are we stitching today?",
    studioAutoTitle: "Have a photo of a design?",
    studioAutoBody: "Upload it — our AI reads the details and drafts your order.",
    studioAutoBadge: "New",
    studioLibraryTitle: "Or start from a design",
    // V4 — Discovery Board (Pinterest-style visual feed)
    boardHeadline: "Explore designs",
    boardSub: "Tap a look to make it yours",
    boardFloatingCta: "Design your own",
  },

  // /app/create — the first screen: build it yourself (MYOD) or share
  // photos of a design and let the AI prefill the order (auto-design).
  create: {
    title: "What do you want to make today?",
    body: "Build it detail by detail, or show us a design you already love.",
    myodTitle: "Create your own design",
    myodBody:
      "Pick every detail yourself — cut, neckline, sleeves, add-ons — and watch it sketched as you go.",
    autoTitle: "Share a design with us",
    autoBody:
      "Upload or snap photos of a blouse you love. We'll read the design and fill in your order.",
    autoBadge: "New",
  },

  autoDesign: {
    // Photo picker
    pickerTitle: "Share a design with us",
    pickerBody:
      "Add photos of the design you love — the front, back and sleeves help the most.",
    uploadCta: "Upload photos",
    captureCta: "Take a photo",
    photoTip: "Clear, well-lit photos work best · up to 6",
    photoCount: (n: number, max: number) => `${n} / ${max} photos`,
    removePhoto: "Remove photo",
    analyzeCta: "Read this design",
    // Login gate on the Read CTA (anonymous visitors)
    loginTitle: "Log in to read your design",
    loginMessage: "Verify your phone once — your design and photos stay with your account.",
    uploading: "Uploading your photos…",
    // Analyzing (live checklist)
    analyzingTitle: "Reading your design…",
    stillReading: "still reading…",
    analyzingBody: "Matching what we see to our catalogue, one detail at a time.",
    cancel: "Cancel",
    notSeen: "Not clear from the photos",
    found: (n: number) => (n === 1 ? "1 found" : `${n} found`),
    // Garment fallback
    garmentTitle: "Which garment is this?",
    garmentBody: "We couldn't tell from the photos — pick it and we'll keep going.",
    // Gap steps (MYOD over the undetected critical components)
    gapsTitle: (n: number) =>
      n === 1 ? "One detail to confirm" : `${n} details to confirm`,
    gapsBody: "We couldn't see these clearly — pick them and we'll finish your order.",
    // Review (draft order sheet)
    reviewTitle: "Review your design",
    reviewBody: "Everything we found is pre-selected. Change anything you like, then order.",
    reviewSummary: (found: number, total: number) =>
      total > 0 ? `We found ${found} of ${total} key details` : "Design read",
    reviewCta: "Review & order",
    orderCta: "Order now",
    orderError: "We couldn't create your order. Please try again.",
    // Errors
    errorTitle: "Couldn't read the design",
    errorRetry: "Try again",
    errorBusy: "Our AI is busy right now — please try again in a minute.",
    startOver: "Choose different photos",
  },

  myod: {
    // Hero card at the top of the library page
    bannerEyebrow: "Be your own fashion designer",
    bannerTitle: "You dream it,\nwe stitch it",
    bannerBody: "Sleeves, necklines, drama — dial it up, our AI sketches it as you go.",
    bannerCta: "Start designing",
    // Chat-first configurator
    sheetTitle: "Make Your Own Draep",
    chooseEyebrow: "Choose your",
    loadingTree: "Loading your design options…",
    // /app/create garment picker — the first screen when the catalogue
    // carries more than one enabled garment; single-garment catalogues
    // skip straight to the configurator
    pickerTitle: "What do you want to get stitched today?",
    pickerBody: "Pick a garment to start configuring or designing.",
    pickerEmpty: "No garments are available right now.",
    pickerRetry: "Try again",
    pickerFromPrice: "Starting",
    generating: "Designing…",
    // Full-page takeover while the AI redraws the sketch
    sketchTitle: "Sketching it for you",
    sketchHint: "This usually takes under a minute",
    // Step-intro overlay: eyebrow above the step title before it flies up
    // into the host header. Extras gets its own phrasing ("…your Fit,
    // details & add-ons" would read wrong).
    introEyebrow: "Now choose your",
    introEyebrowExtras: "Up next",
    done: "Done",
    // Final CTA on the extras step + completion view — the garment name
    // comes from the catalog entry being designed, never a hardcoded one.
    finalCta: (garment: string) => `Generate ${garment}`,
    aiPreviewCta: "AI Preview",
    orderNowCta: "Order Now",
    finalTitle: (garment: string) => `Your ${garment} is ready`,
    finalBody: "Every choice you made is reflected in the previews above.",
    finalKeepEditing: "Keep editing",
    finalDone: "Back to library",
    // AI render of the finished garment (front / back / side)
    renderViewsCaption: (garment: string) =>
      `Every choice you made, in one render showing your ${garment} from the front, back and side.`,
    renderLoading: (garment: string) => `Rendering your ${garment}…`,
    renderFailed: "We couldn't render the preview images.",
    renderMissed: "Didn't render",
    renderRetry: "Retry",
    finalIndicativeNote: (garment: string) =>
      `This preview is indicative only — your ${garment} will be stitched on the selections you made. You can review them on the order page.`,
    regenerate: "Regenerate",
    completeOrder: "Complete Order",
    // Pricing shown alongside options and as a running total
    estTotal: "Estimated total",
    nextCta: "Next",
    priceTaxNote: "including taxes",
    priceSheetTitle: "Price breakdown",
    priceBaseLine: (garment: string) => `Base ${garment}`,
    priceSheetNote:
      "Estimate for your selections — the final price is confirmed when you book.",
    regenTitle: "Refine the render",
    regenBody: "Tell us what to change — we'll redraw the photos keeping your design.",
    regenNote:
      "Regeneration only redraws the photos — all your selections stay exactly the same. To change the design itself, go back to the editing flow and change it there.",
    regenPlaceholder: "e.g. make the piping thinner, deepen the back cut",
    regenCta: "Regenerate",
    tryOnCta: "Try it on",
    // Chat bar
    chatPlaceholder: "Describe a change…  e.g. make the neckline deeper",
    chatSend: "Apply",
    chatMic: "Speak",
    chatListening: "Listening…",
    chatError: "Couldn't apply that. Try again.",
    // Errors
    errorTitle: "Couldn't design that",
    errorRetry: "Try again",
  },

  stylist: {
    title: "Call a designer",
    subtitle: "Talk to our AI stylist over video",
    cta: "Call a designer",
    startCall: "Start video call",
    startCallBody:
      "Our AI fashion designer will guide you through a personalised blouse design consultation.",
    connecting: "Calling…",
    connected: "Connected",
    ringing: "Ringing…",
    ended: "Call ended",
    endCall: "End call",
    mute: "Mute",
    unmute: "Unmute",
    videoOn: "Video on",
    videoOff: "Video off",
    cameraOff: "Camera off",
    encrypted: "End-to-end encrypted",
    camPermissionTitle: "Camera & mic access needed",
    camPermissionBody:
      "Allow camera and microphone so our AI designer can see you and talk to you.",
    permDenied: "Camera access was blocked. Please allow it in your browser settings.",
    designsLabel: "Designs",
    errorTitle: "Couldn't start the call",
    errorRetry: "Try again",
    back: "Back",
    designFailed: "Couldn't render that design",
    // Design generation in progress
    sketching: "Sketching your design…",
    sketchingHint: "This usually takes under a minute",
    // Dropped-call error modal
    callDroppedTitle: "Call dropped",
    callDroppedBody: "Your connection was unstable, so the call ended.",
    // Back-arrow confirmation while a call is live
    endCallTitle: "End this call?",
    endCallBody:
      "The call will end and the design previews from this session will be lost.",
    keepCalling: "Keep calling",
    endNow: "End call",
    // Pre-call prep tips
    prepTitle: "Before you dial",
    prepLightTitle: "Find good light",
    prepLightBody: "Face a window or lamp so the designer sees you clearly.",
    prepFrameTitle: "Frame your upper body",
    prepFrameBody: "Sit back a little — waist up, fully in view.",
    prepQuietTitle: "Keep it quiet",
    prepQuietBody: "A calm space or earphones makes the chat easier.",
  },
} as const;
