import type {
  Category,
  ContributionRole,
  Locale,
  TradeTag,
} from "@/lib/domain/catalog";

type Translations = readonly [en: string, mr: string, hi: string];

const copy = {
  skip: ["Skip to content", "मुख्य मजकुराकडे जा", "मुख्य सामग्री पर जाएँ"],
  build: ["Build a portfolio", "पोर्टफोलिओ तयार करा", "पोर्टफोलियो बनाएँ"],
  find: ["Find examples", "कामाची उदाहरणे शोधा", "काम के उदाहरण खोजें"],
  locale: ["Language", "भाषा", "भाषा"],
  mainNav: ["Main", "मुख्य नेव्हिगेशन", "मुख्य नेविगेशन"],
  resultCount: ["Matching examples", "जुळणारी उदाहरणे", "मिलते-जुलते उदाहरण"],
  galleryPhoto: ["Photo", "फोटो", "तस्वीर"],
  headline: [
    "Make your work easier to find.",
    "तुमचे काम लोकांपर्यंत पोहोचवा.",
    "अपने काम तक लोगों की पहुँच आसान बनाएँ।",
  ],
  intro: [
    "Turn your work photos into a portfolio you can share. Add what you did, choose which photos to show, and help customers find relevant examples.",
    "कामाच्या फोटोंमधून शेअर करता येईल असा पोर्टफोलिओ तयार करा. तुमचे योगदान लिहा आणि ग्राहकांना दाखवायचे फोटो निवडा.",
    "अपने काम की तस्वीरों से शेयर करने योग्य पोर्टफोलियो बनाएँ। अपना योगदान बताएँ और ग्राहकों को दिखाने वाली तस्वीरें चुनें।",
  ],
  choose: ["Choose my photos", "माझे फोटो निवडा", "मेरी तस्वीरें चुनें"],
  sample: ["Use sample photos", "नमुना फोटो वापरा", "नमूने की तस्वीरें इस्तेमाल करें"],
  sampleNote: [
    "Fictional sample photo",
    "काल्पनिक नमुना फोटो",
    "काल्पनिक नमूना तस्वीर",
  ],
  guide: [
    "Choose photos you want to consider for your portfolio. You will review everything before it becomes public.",
    "पोर्टफोलिओसाठी योग्य वाटणारे फोटो निवडा. ते सार्वजनिक होण्यापूर्वी तुम्ही सर्व तपासाल.",
    "पोर्टफोलियो के लिए तस्वीरें चुनें। सार्वजनिक होने से पहले आप सब कुछ देखेंगे।",
  ],
  limits: [
    "JPEG, PNG or WebP. Up to 20 files, 10 MiB each, and 60 MiB per selection.",
    "JPEG, PNG किंवा WebP. एका निवडीत २० फाइल, प्रत्येक १० MiB आणि एकूण ६० MiB पर्यंत.",
    "JPEG, PNG या WebP। एक बार में 20 फ़ाइलें, हर फ़ाइल 10 MiB और कुल 60 MiB तक।",
  ],
  library: ["Selected photos", "निवडलेले फोटो", "चुनी हुई तस्वीरें"],
  other: ["Other selected photos", "इतर निवडलेले फोटो", "बाकी चुनी हुई तस्वीरें"],
  projects: ["Projects to review", "तपासायची कामे", "समीक्षा के लिए काम"],
  groupingTip: [
    "Move photos that show the same job into one project.",
    "एकाच कामाचे फोटो एकाच प्रकल्पात हलवा.",
    "एक ही काम की तस्वीरें एक प्रोजेक्ट में रखें।",
  ],
  emptyPhotos: [
    "Your selected photos appear here.",
    "तुमचे निवडलेले फोटो इथे दिसतील.",
    "चुनी गई तस्वीरें यहाँ दिखेंगी।",
  ],
  emptyProjects: [
    "Add a project and move photos into it to start.",
    "सुरुवातीस एक प्रकल्प जोडा आणि त्यात फोटो हलवा.",
    "शुरू करने के लिए एक प्रोजेक्ट जोड़ें और उसमें तस्वीरें रखें।",
  ],
  addProject: ["Add project", "प्रकल्प जोडा", "प्रोजेक्ट जोड़ें"],
  project: ["Untitled project", "नाव नसलेला प्रकल्प", "बिना शीर्षक का प्रोजेक्ट"],
  review: ["Review project", "प्रकल्प तपासा", "प्रोजेक्ट की समीक्षा करें"],
  draft: ["Draft", "मसुदा", "मसौदा"],
  approved: ["Approved", "मंजूर", "स्वीकृत"],
  published: ["Published", "प्रकाशित", "प्रकाशित"],
  withdrawn: ["Hidden", "लपवलेला", "छिपा हुआ"],
  deleting: [
    "Hidden; deletion pending",
    "लपवलेला; हटवणे बाकी",
    "छिपा हुआ; हटाना बाकी",
  ],
  duplicate: ["Exact duplicate", "तंतोतंत जुळणारा फोटो", "हूबहू समान तस्वीर"],
  private: ["Private", "खाजगी", "निजी"],
  keepPrivate: ["Keep private", "खाजगी ठेवा", "निजी रखें"],
  restore: ["Use in draft", "मसुद्यात वापरा", "मसौदे में इस्तेमाल करें"],
  remove: ["Remove", "काढा", "हटाएँ"],
  move: ["Move", "हलवा", "रखें"],
  unassigned: ["Outside projects", "प्रकल्पाबाहेर", "प्रोजेक्ट से बाहर"],
  newProject: ["New project", "नवीन प्रकल्प", "नया प्रोजेक्ट"],
  split: [
    "Split selected photos",
    "निवडलेले फोटो वेगळे करा",
    "चुनी गई तस्वीरें अलग करें",
  ],
  splitSelect: ["Select for split", "वेगळे करण्यासाठी निवडा", "अलग करने के लिए चुनें"],
  combine: ["Combine into", "यात एकत्र करा", "इसमें जोड़ें"],
  deleteProject: ["Remove project", "प्रकल्प काढा", "प्रोजेक्ट हटाएँ"],
  sourceDate: ["Photo date", "फोटोची तारीख", "तस्वीर की तारीख"],
  sharePhoto: [
    "Show this photo publicly",
    "हा फोटो सार्वजनिक दाखवा",
    "यह तस्वीर सार्वजनिक दिखाएँ",
  ],
  context: ["Suggested caption", "सुचवलेले वर्णन", "सुझाया विवरण"],
  aiConsent: [
    "Send compressed copies of these photos to Gemini for suggestions.",
    "सूचनांसाठी या फोटोंच्या संकुचित प्रती Gemini ला पाठवा.",
    "सुझावों के लिए इन तस्वीरों की संपीड़ित प्रतियाँ Gemini को भेजें।",
  ],
  aiAction: ["Suggest projects", "प्रकल्प सुचवा", "प्रोजेक्ट सुझाएँ"],
  cancel: ["Cancel processing", "प्रक्रिया रद्द करा", "प्रक्रिया रद्द करें"],
  working: [
    "Processing photos…",
    "फोटोंवर प्रक्रिया सुरू आहे…",
    "तस्वीरें तैयार हो रही हैं…",
  ],
  sampleReplay: [
    "Demo sample — saved suggestions",
    "प्रात्यक्षिक नमुना — जतन केलेल्या सूचना",
    "डेमो नमूना — सहेजे सुझाव",
  ],
  liveSuggestions: [
    "Live AI suggestions — review before sharing",
    "थेट AI सूचना — शेअर करण्यापूर्वी तपासा",
    "लाइव AI सुझाव — शेयर करने से पहले देखें",
  ],
  sampleError: [
    "The sample could not be loaded. You can still choose your photos.",
    "नमुना उघडता आला नाही. तुम्ही तुमचे फोटो निवडू शकता.",
    "नमूना नहीं खुला। आप अपनी तस्वीरें चुन सकते हैं।",
  ],
  aiError: [
    "Suggestions are unavailable. You can keep organizing photos manually.",
    "सूचना उपलब्ध नाहीत. फोटो स्वतः लावू शकता.",
    "सुझाव उपलब्ध नहीं हैं। तस्वीरें खुद व्यवस्थित कर सकते हैं।",
  ],
  aiPhotoError: [
    "Suggestions were unavailable for this photo.",
    "या फोटोसाठी सूचना मिळाल्या नाहीत.",
    "इस तस्वीर के लिए सुझाव नहीं मिले।",
  ],
  stale: [
    "The draft changed. Run suggestions again for the updated selection.",
    "मसुदा बदलला. नव्या निवडीसाठी पुन्हा सूचना घ्या.",
    "मसौदा बदला है। नई तस्वीरों के लिए फिर सुझाव लें।",
  ],
  fileFormat: [
    "Use a JPEG, PNG or WebP photo.",
    "JPEG, PNG किंवा WebP फोटो वापरा.",
    "JPEG, PNG या WebP तस्वीर इस्तेमाल करें।",
  ],
  fileSize: [
    "The file exceeds 10 MiB.",
    "फाइल १० MiB पेक्षा मोठी आहे.",
    "फ़ाइल 10 MiB से बड़ी है।",
  ],
  fileRead: [
    "This photo could not be opened.",
    "हा फोटो उघडता आला नाही.",
    "यह तस्वीर नहीं खुली।",
  ],
  fileCount: [
    "Your draft can hold up to 20 photos.",
    "मसुद्यात २० पर्यंत फोटो ठेवता येतात.",
    "मसौदे में अधिकतम 20 तस्वीरें रख सकते हैं।",
  ],
  selectionSize: [
    "This selection exceeds 60 MiB.",
    "ही निवड ६० MiB पेक्षा मोठी आहे.",
    "यह चयन 60 MiB से बड़ा है।",
  ],
  title: ["Project title", "प्रकल्पाचे नाव", "प्रोजेक्ट का शीर्षक"],
  description: ["Description", "वर्णन", "विवरण"],
  role: ["My contribution", "माझे योगदान", "मेरा योगदान"],
  selectRole: [
    "Choose your contribution",
    "तुमचे योगदान निवडा",
    "अपना योगदान चुनें",
  ],
  category: ["Category", "कामाचा प्रकार", "काम का प्रकार"],
  tags: ["Task details", "कामाचे तपशील", "काम का विवरण"],
  date: [
    "Project date (optional)",
    "प्रकल्पाची तारीख (ऐच्छिक)",
    "प्रोजेक्ट की तारीख (वैकल्पिक)",
  ],
  usePhotoDate: ["Use this date", "ही तारीख वापरा", "यह तारीख इस्तेमाल करें"],
  before: ["Before", "आधी", "पहले"],
  after: ["After", "नंतर", "बाद में"],
  beforeAfter: [
    "Show before and after (optional)",
    "आधी आणि नंतर दाखवा (ऐच्छिक)",
    "पहले और बाद में दिखाएँ (वैकल्पिक)",
  ],
  noPair: ["No photo selected", "फोटो निवडलेला नाही", "कोई तस्वीर नहीं चुनी"],
  acknowledge: [
    "I have permission to share the selected photos.",
    "निवडलेले फोटो शेअर करण्याची मला परवानगी आहे.",
    "मुझे चुनी हुई तस्वीरें शेयर करने की अनुमति है।",
  ],
  approve: ["Approve project", "प्रकल्प मंजूर करा", "प्रोजेक्ट स्वीकृत करें"],
  titleRequired: [
    "Enter a project title of up to 100 characters.",
    "प्रकल्पाचे नाव १०० अक्षरांपर्यंत लिहा.",
    "प्रोजेक्ट का शीर्षक 100 अक्षरों तक लिखें।",
  ],
  descriptionRequired: [
    "Describe the work in up to 560 characters.",
    "केलेल्या कामाचे वर्णन ५६० अक्षरांपर्यंत लिहा.",
    "किए गए काम का विवरण 560 अक्षरों तक लिखें।",
  ],
  roleRequired: [
    "Choose your contribution.",
    "या कामातील तुमचे योगदान निवडा.",
    "इस काम में अपना योगदान चुनें।",
  ],
  publicPhotoRequired: [
    "Choose a photo from this project to share.",
    "शेअर करण्यासाठी या प्रकल्पातील एक फोटो निवडा.",
    "शेयर करने के लिए इस प्रोजेक्ट की एक तस्वीर चुनें।",
  ],
  permissionRequired: [
    "Confirm you have permission to share these photos.",
    "हे फोटो शेअर करण्याची परवानगी असल्याचे मान्य करा.",
    "पुष्टि करें कि आपको ये तस्वीरें शेयर करने की अनुमति है।",
  ],
  displayName: ["Display name", "दाखवायचे नाव", "दिखाया जाने वाला नाम"],
  serviceArea: ["Broad service area", "कामाचा परिसर", "सेवा का क्षेत्र"],
  contact: [
    "Business WhatsApp number (optional, with country code)",
    "व्यवसायाचा WhatsApp क्रमांक (ऐच्छिक, देशाच्या कोडसह)",
    "व्यावसायिक WhatsApp नंबर (वैकल्पिक, देश कोड के साथ)",
  ],
  publicContact: ["Public contact", "सार्वजनिक संपर्क", "सार्वजनिक संपर्क"],
  preview: [
    "Preview portfolio",
    "पोर्टफोलिओचे पूर्वदृश्य",
    "पोर्टफोलियो का पूर्वावलोकन",
  ],
  previewLabel: ["Public preview", "सार्वजनिक पूर्वदृश्य", "सार्वजनिक पूर्वावलोकन"],
  publish: [
    "Publish portfolio",
    "पोर्टफोलिओ प्रकाशित करा",
    "पोर्टफोलियो प्रकाशित करें",
  ],
  publishNote: [
    "Approved examples and your chosen contact will be visible to visitors. Examples can appear in search.",
    "मंजूर उदाहरणे आणि निवडलेला संपर्क अभ्यागतांना दिसतील. उदाहरणे शोधात दिसू शकतात.",
    "स्वीकृत उदाहरण और चुना संपर्क आगंतुकों को दिखेंगे। उदाहरण खोज में आ सकते हैं।",
  ],
  displayNameError: [
    "Enter a display name.",
    "दाखवण्यासाठी नाव लिहा.",
    "दिखाने के लिए नाम दर्ज करें।",
  ],
  serviceAreaError: [
    "Enter the area where you work.",
    "तुम्ही काम करता तो परिसर लिहा.",
    "वह इलाका दर्ज करें जहाँ आप काम करते हैं।",
  ],
  contactError: [
    "Include the country code and 8 to 15 digits, or leave this field empty.",
    "देशाचा कोड धरून ८ ते १५ अंक लिहा किंवा हे रकाने रिकामे ठेवा.",
    "देश कोड सहित ८ से १५ अंक दर्ज करें या यह जगह खाली छोड़ें।",
  ],
  reviewProjectsError: [
    "Review your selection and approve at least one project.",
    "निवड तपासा आणि किमान एका प्रकल्पाला मंजुरी द्या.",
    "अपना चयन जाँचें और कम से कम एक प्रोजेक्ट स्वीकृत करें।",
  ],
  previewError: [
    "Approve at least one project and enter a display name and service area. Use a full international WhatsApp number if adding contact.",
    "किमान एक प्रकल्प मंजूर करा आणि नाव व परिसर नोंदवा. संपर्कासाठी पूर्ण आंतरराष्ट्रीय WhatsApp क्रमांक वापरा.",
    "कम से कम एक प्रोजेक्ट स्वीकृत करें और नाम व क्षेत्र दर्ज करें। संपर्क जोड़ने पर पूरा अंतरराष्ट्रीय WhatsApp नंबर इस्तेमाल करें।",
  ],
  edit: ["Edit draft", "मसुदा संपादित करा", "मसौदा संपादित करें"],
  open: [
    "Open public portfolio",
    "सार्वजनिक पोर्टफोलिओ उघडा",
    "सार्वजनिक पोर्टफोलियो खोलें",
  ],
  copy: [
    "Copy portfolio link",
    "पोर्टफोलिओची लिंक कॉपी करा",
    "पोर्टफोलियो लिंक कॉपी करें",
  ],
  copied: ["Link copied.", "लिंक कॉपी झाली.", "लिंक कॉपी हो गई।"],
  qr: ["Show link QR code", "लिंकचा QR कोड दाखवा", "लिंक का QR कोड दिखाएँ"],
  hideQr: ["Hide QR code", "QR कोड लपवा", "QR कोड छिपाएँ"],
  share: ["Share link", "लिंक शेअर करा", "लिंक शेयर करें"],
  read: ["Read aloud", "मोठ्याने वाचा", "बोलकर पढ़ें"],
  noVoice: [
    "Read-aloud is unavailable for this language on this device.",
    "या उपकरणावर या भाषेसाठी मोठ्याने वाचण्याची सोय उपलब्ध नाही.",
    "इस उपकरण पर इस भाषा को बोलकर पढ़ने की सुविधा उपलब्ध नहीं है।",
  ],
  stopRead: ["Stop reading", "वाचन थांबवा", "पढ़ना रोकें"],
  recover: [
    "Recover a portfolio",
    "पोर्टफोलिओचा ताबा परत मिळवा",
    "पोर्टफोलियो वापस पाएँ",
  ],
  manage: [
    "Manage portfolio",
    "पोर्टफोलिओ व्यवस्थापित करा",
    "पोर्टफोलियो प्रबंधित करें",
  ],
  codeLabel: ["Recovery code", "पुनर्प्राप्ती कोड", "रिकवरी कोड"],
  codeNote: [
    "Save this recovery code somewhere private. It is shown once and lets you manage this portfolio.",
    "हा कोड खाजगी जागी जतन करा. तो एकदाच दिसतो आणि त्याने पोर्टफोलिओ व्यवस्थापित करता येतो.",
    "इस कोड को निजी जगह पर सुरक्षित रखें। यह एक बार दिखेगा और इससे आप पोर्टफोलियो प्रबंधित कर सकते हैं।",
  ],
  codeDone: ["I saved my code", "मी कोड जतन केला", "मैंने कोड सुरक्षित किया"],
  withdraw: [
    "Remove from public view",
    "सार्वजनिक दृश्यातून काढा",
    "सार्वजनिक दृश्य से हटाएँ",
  ],
  withdrawNote: [
    "Hide this portfolio and its images from new public requests? Copies already downloaded may still exist.",
    "पोर्टफोलिओ आणि फोटो नव्या सार्वजनिक विनंत्यांपासून लपवायचे? आधी डाउनलोड केलेल्या प्रती राहू शकतात.",
    "पोर्टफोलियो और उसकी तस्वीरें नई सार्वजनिक पहुँच से छिपाएँ? पहले डाउनलोड की गई प्रतियाँ रह सकती हैं।",
  ],
  delete: ["Delete stored content", "साठवलेला मजकूर हटवा", "संग्रहीत सामग्री हटाएँ"],
  deleteNote: [
    "Delete this portfolio and its stored images?",
    "हा पोर्टफोलिओ आणि साठवलेले फोटो हटवायचे?",
    "यह पोर्टफोलियो और उसकी संग्रहीत तस्वीरें हटाएँ?",
  ],
  clear: ["Clear current draft", "सध्याचा मसुदा काढा", "मौजूदा मसौदा हटाएँ"],
  clearNote: [
    "Clear the current draft and keep a copy in the archive on this device?",
    "सध्याचा मसुदा काढून त्याची प्रत या उपकरणावरील संग्रहात ठेवायची?",
    "मौजूदा मसौदा हटाएँ और उसकी एक प्रति इस डिवाइस की संग्रह सूची में रखें?",
  ],
  localDraft: [
    "Your private draft stays on this device.",
    "तुमचा खाजगी मसुदा या उपकरणावर राहतो.",
    "आपका निजी मसौदा इसी उपकरण पर रहता है।",
  ],
  storageError: [
    "Your draft could not be saved on this device.",
    "या उपकरणावर मसुदा जतन करता आला नाही.",
    "इस उपकरण पर मसौदा सहेजा नहीं जा सका।",
  ],
  storageBlocked: [
    "Close older Kaam Kundali tabs, then retry saving on this device.",
    "काम कुंडलीचे जुने टॅब बंद करा आणि या उपकरणावर पुन्हा जतन करा.",
    "काम कुंडली के पुराने टैब बंद करें और इस डिवाइस पर फिर से सहेजें।",
  ],
  retryStorage: [
    "Retry device storage",
    "उपकरणावर पुन्हा जतन करा",
    "डिवाइस पर फिर से सहेजें",
  ],
  draftSaved: [
    "Draft saved on this device.",
    "मसुदा या उपकरणावर जतन केला.",
    "मसौदा इस डिवाइस पर सहेज लिया गया।",
  ],
  draftConflict: [
    "Another tab changed the current draft. Your copy is preserved on this device.",
    "दुसऱ्या टॅबमध्ये सध्याचा मसुदा बदलला. तुमची प्रत या उपकरणावर जतन केली आहे.",
    "दूसरे टैब में मौजूदा मसौदा बदला। आपकी प्रति इस डिवाइस पर सहेज ली गई है।",
  ],
  preservedChanged: [
    "This preserved copy changed in another tab. Load the current draft to review it.",
    "जतन केलेली प्रत दुसऱ्या टॅबमध्ये बदलली. तपासण्यासाठी सध्याचा मसुदा उघडा.",
    "सहेजी गई प्रति दूसरे टैब में बदली है। समीक्षा के लिए मौजूदा मसौदा खोलें।",
  ],
  openPreserved: [
    "Open preserved copy",
    "जतन केलेली प्रत उघडा",
    "सहेजी गई प्रति खोलें",
  ],
  loadCurrent: ["Load current draft", "सध्याचा मसुदा उघडा", "मौजूदा मसौदा खोलें"],
  requestError: [
    "This action did not finish. Try again.",
    "ही कृती पूर्ण झाली नाही. पुन्हा प्रयत्न करा.",
    "यह काम पूरा नहीं हुआ। फिर कोशिश करें।",
  ],
  retryOwner: [
    "The portfolio changed. Review its status before trying again.",
    "पोर्टफोलिओ बदलला. पुन्हा प्रयत्न करण्यापूर्वी स्थिती तपासा.",
    "पोर्टफोलियो बदल गया। फिर कोशिश करने से पहले स्थिति देखें।",
  ],
  related: ["Related examples", "संबंधित कामाची उदाहरणे", "मिलते-जुलते उदाहरण"],
  searchIntro: [
    "Choose a trade to find examples shared by contributors.",
    "योगदानकर्त्यांनी शेअर केलेली उदाहरणे शोधण्यासाठी कामाचा प्रकार निवडा.",
    "योगदानकर्ताओं के साझा उदाहरण खोजने के लिए काम का प्रकार चुनें।",
  ],
  chooseCategory: [
    "Choose a category",
    "कामाचा प्रकार निवडा",
    "काम का प्रकार चुनें",
  ],
  search: ["Search examples", "उदाहरणे शोधा", "उदाहरण खोजें"],
  noResults: [
    "No published examples for this type yet.",
    "या प्रकारासाठी अद्याप प्रकाशित उदाहरणे नाहीत.",
    "इस प्रकार के प्रकाशित उदाहरण अभी नहीं हैं।",
  ],
  searchPhoto: [
    "Use a problem photo (optional)",
    "समस्येचा फोटो वापरा (ऐच्छिक)",
    "समस्या की तस्वीर इस्तेमाल करें (वैकल्पिक)",
  ],
  searchPhotoNote: [
    "A compressed copy is sent to Gemini if you ask for a suggestion. This app uses the copy for search and discards it after processing.",
    "सूचना मागितल्यास संकुचित प्रत Gemini ला पाठवली जाते. अॅप ती शोधासाठी वापरते आणि प्रक्रियेनंतर काढते.",
    "सुझाव माँगने पर संपीड़ित प्रति Gemini को भेजी जाएगी। यह ऐप उसे खोज के लिए इस्तेमाल करता है और प्रक्रिया के बाद हटाता है।",
  ],
  classify: ["Suggest a category", "कामाचा प्रकार सुचवा", "काम का प्रकार सुझाएँ"],
  reviewCategory: [
    "Review the suggested category before searching.",
    "शोधण्यापूर्वी सुचवलेला प्रकार तपासा.",
    "खोजने से पहले सुझाया प्रकार देखें।",
  ],
  ambiguous: [
    "Choose the category that best describes the work.",
    "कामाशी जुळणारा प्रकार निवडा.",
    "वह प्रकार चुनें जो काम का सबसे अच्छा वर्णन करता है।",
  ],
  matched: ["Matched on", "जुळलेले तपशील", "इनसे मेल मिला"],
  matchCategory: [
    "Matched on the published category.",
    "प्रकाशित प्रकाराशी जुळले.",
    "प्रकाशित श्रेणी से मेल मिला।",
  ],
  view: ["View portfolio", "पोर्टफोलिओ पहा", "पोर्टफोलियो देखें"],
  enquiry: [
    "Prepare an enquiry",
    "चौकशीचा संदेश तयार करा",
    "पूछताछ का संदेश तैयार करें",
  ],
  enquiryDraft: ["Enquiry preview", "चौकशीचे पूर्वदृश्य", "पूछताछ का पूर्वावलोकन"],
  enquiryAbout: [
    "Hello, I’d like to ask about your work on",
    "नमस्कार, मला तुमच्या या कामाबद्दल विचारायचे आहे",
    "नमस्ते, मैं आपके इस काम के बारे में पूछना चाहता/चाहती हूँ",
  ],
  noContact: [
    "This portfolio has no public contact.",
    "या पोर्टफोलिओवर सार्वजनिक संपर्क नाही.",
    "इस पोर्टफोलियो में सार्वजनिक संपर्क नहीं है।",
  ],
  demo: [
    "Fictional demo portfolio",
    "काल्पनिक प्रात्यक्षिक पोर्टफोलिओ",
    "काल्पनिक डेमो पोर्टफोलियो",
  ],
  attributed: [
    "Projects and contributions described by",
    "प्रकल्प आणि योगदान यांचे वर्णन",
    "काम और योगदान का वर्णन",
  ],
  sharedProjects: ["shared projects", "शेअर केलेले प्रकल्प", "शेयर किए प्रोजेक्ट"],
  sharedProject: ["shared project", "शेअर केलेला प्रकल्प", "शेयर किया प्रोजेक्ट"],
  photoCount: ["photos", "फोटो", "तस्वीरें"],
  onePhoto: ["photo", "फोटो", "तस्वीर"],
  confirmPair: [
    "These photos show the same project in this order.",
    "हे फोटो याच प्रकल्पाचे आहेत आणि हा क्रम योग्य आहे.",
    "ये तस्वीरें इसी प्रोजेक्ट की हैं और इनका क्रम सही है।",
  ],
  pairError: [
    "Choose two different photos and confirm their order.",
    "दोन वेगळे फोटो निवडा आणि त्यांचा क्रम निश्चित करा.",
    "दो अलग तस्वीरें चुनें और उनके क्रम की पुष्टि करें।",
  ],
  history: ["Publication history", "प्रकाशनाचा इतिहास", "प्रकाशन का इतिहास"],
  emptyHistory: [
    "This portfolio has no published versions yet.",
    "या पोर्टफोलिओची आवृत्ती अद्याप प्रकाशित झालेली नाही.",
    "इस पोर्टफोलियो का कोई संस्करण अभी प्रकाशित नहीं हुआ है।",
  ],
  sameProject: [
    "Do these photos belong to the same project?",
    "हे फोटो एकाच प्रकल्पाचे आहेत का?",
    "क्या ये तस्वीरें एक ही प्रोजेक्ट की हैं?",
  ],
  privateSuggestion: [
    "Consider keeping this photo private.",
    "हा फोटो खाजगी ठेवण्याचा विचार करा.",
    "इस तस्वीर को निजी रखने पर विचार करें।",
  ],
  draftLoad: [
    "Loading your draft…",
    "तुमचा मसुदा उघडत आहे…",
    "आपका मसौदा खुल रहा है…",
  ],
  clearPair: ["Clear comparison", "तुलना काढा", "तुलना हटाएँ"],
  projectsReady: ["ready to publish", "प्रकाशनासाठी तयार", "प्रकाशन के लिए तैयार"],
  projectsNeedReview: ["still need review", "अजून तपासायचे", "अभी समीक्षा बाकी है"],
  unpublishedChanges: [
    "Unpublished draft changes.",
    "मसुद्यात अप्रकाशित बदल आहेत.",
    "मसौदे में अप्रकाशित बदलाव हैं।",
  ],
  publishedUnchanged: [
    "Visitors still see the published version.",
    "अभ्यागतांना अजून प्रकाशित आवृत्ती दिसते.",
    "आगंतुकों को अभी प्रकाशित संस्करण दिखता है।",
  ],
  publicStatus: ["Public status", "सार्वजनिक स्थिती", "सार्वजनिक स्थिति"],
  notPublished: ["Unpublished", "अप्रकाशित", "अप्रकाशित"],
  statusUnavailable: ["Unavailable", "उपलब्ध नाही", "उपलब्ध नहीं"],
  refreshOwner: [
    "Refresh portfolio status",
    "पोर्टफोलिओची स्थिती पुन्हा तपासा",
    "पोर्टफोलियो की स्थिति फिर जाँचें",
  ],
  contentLanguage: [
    "Portfolio content language",
    "पोर्टफोलिओच्या मजकुराची भाषा",
    "पोर्टफोलियो की सामग्री की भाषा",
  ],
  manualDraft: ["Manual grouping", "स्वतः केलेले गट", "खुद बनाए गए समूह"],
  ownerWorking: [
    "Working on your portfolio…",
    "पोर्टफोलिओवर प्रक्रिया सुरू आहे…",
    "आपके पोर्टफोलियो पर काम चल रहा है…",
  ],
  privateWorkCanceled: [
    "Private preparation canceled. Public availability stays the same.",
    "खाजगी तयारी रद्द झाली. सार्वजनिक उपलब्धतेत बदल झाला नाही.",
    "निजी तैयारी रद्द हुई। सार्वजनिक उपलब्धता पहले जैसी है।",
  ],
  preparePreview: [
    "Prepare final preview",
    "अंतिम पूर्वदृश्य तयार करा",
    "अंतिम पूर्वावलोकन तैयार करें",
  ],
  finalPreviewLabel: [
    "Final public preview",
    "अंतिम सार्वजनिक पूर्वदृश्य",
    "अंतिम सार्वजनिक पूर्वावलोकन",
  ],
  stagePrivately: [
    "Preparing the final preview uploads your approved photos privately. Review the final version before publishing.",
    "अंतिम पूर्वदृश्यासाठी मंजूर फोटो खाजगीपणे अपलोड केले जातात. प्रकाशित करण्यापूर्वी अंतिम आवृत्ती तपासा.",
    "अंतिम पूर्वावलोकन के लिए स्वीकृत तस्वीरें निजी रूप से अपलोड होती हैं। प्रकाशित करने से पहले अंतिम संस्करण की समीक्षा करें।",
  ],
  combinedFinalPhotos: [
    "Some selected photos became identical after processing. The preview now shows the distinct photos you can publish.",
    "प्रक्रियेनंतर काही निवडलेले फोटो एकसारखे झाले. आता पूर्वदृश्यात प्रकाशित करता येणारे वेगवेगळे फोटो दिसतात.",
    "प्रोसेसिंग के बाद कुछ चुनी हुई तस्वीरें एक जैसी हो गईं। अब पूर्वावलोकन में प्रकाशित की जा सकने वाली अलग तस्वीरें दिखती हैं।",
  ],
  collapsedComparison: [
    "The two comparison photos became identical after processing. The final preview shows a single photo for",
    "प्रक्रियेनंतर तुलनेतील दोन्ही फोटो एकसारखे झाले. अंतिम पूर्वदृश्यात या प्रकल्पासाठी एकच फोटो दिसतो",
    "प्रोसेसिंग के बाद तुलना की दोनों तस्वीरें एक जैसी हो गईं। अंतिम पूर्वावलोकन में इस प्रोजेक्ट के लिए एक तस्वीर दिखती है",
  ],
  reviewAffected: [
    "Review affected projects",
    "बदललेले प्रकल्प तपासा",
    "बदले हुए प्रोजेक्ट की समीक्षा करें",
  ],
  comparisonUnavailable: [
    "A full comparison with the published version is unavailable. Review the proposed portfolio below.",
    "प्रकाशित आवृत्तीशी पूर्ण तुलना उपलब्ध नाही. खाली प्रस्तावित पोर्टफोलिओ तपासा.",
    "प्रकाशित संस्करण से पूरी तुलना उपलब्ध नहीं है। नीचे प्रस्तावित पोर्टफोलियो की समीक्षा करें।",
  ],
  publicationOmissions: [
    "Changes to the public portfolio",
    "सार्वजनिक पोर्टफोलिओमधील बदल",
    "सार्वजनिक पोर्टफोलियो में बदलाव",
  ],
  omittedProject: ["Project omitted", "प्रकल्प वगळला", "प्रोजेक्ट हटेगा"],
  omittedPhotos: [
    "public photos removed from",
    "सार्वजनिक फोटो या प्रकल्पातून काढले जातील",
    "सार्वजनिक तस्वीरें इस प्रोजेक्ट से हटेंगी",
  ],
  changedContact: [
    "The public contact will change.",
    "सार्वजनिक संपर्क बदलेल.",
    "सार्वजनिक संपर्क बदल जाएगा।",
  ],
  ownerContextChanged: [
    "The active portfolio changed. Review the current workspace before trying again.",
    "सक्रिय पोर्टफोलिओ बदलला. पुन्हा प्रयत्न करण्यापूर्वी सध्याचे कार्यक्षेत्र तपासा.",
    "सक्रिय पोर्टफोलियो बदल गया। फिर कोशिश करने से पहले मौजूदा कार्यक्षेत्र की समीक्षा करें।",
  ],
  accessRecovered: [
    "Management access recovered.",
    "व्यवस्थापनाचा ताबा परत मिळाला.",
    "प्रबंधन का एक्सेस वापस मिला।",
  ],
  recoveryFailed: [
    "Recovery did not finish. Check your code and try again.",
    "ताबा परत मिळाला नाही. कोड तपासून पुन्हा प्रयत्न करा.",
    "रिकवरी पूरी नहीं हुई। कोड जाँचें और फिर कोशिश करें।",
  ],
  recoverAccessNote: [
    "Recovery gives you management access. To edit a publication on this device, choose Restore latest publication after recovering access.",
    "कोडने पोर्टफोलिओचा ताबा मिळतो. या उपकरणावर प्रकाशन संपादित करण्यासाठी ताबा मिळाल्यावर शेवटचे प्रकाशन परत आणा.",
    "कोड से प्रबंधन का एक्सेस मिलता है। इस डिवाइस पर प्रकाशन संपादित करने के लिए एक्सेस वापस पाने के बाद नवीनतम प्रकाशन लौटाएँ।",
  ],
  noEditableDraft: [
    "No editable draft on this device",
    "या उपकरणावर संपादित करता येणारा मसुदा नाही",
    "इस डिवाइस पर संपादन योग्य मसौदा नहीं है",
  ],
  restoreAvailable: [
    "Restore the latest published content and photos here, even if the portfolio is hidden. Original photos and unpublished edits stay on the device where you made them.",
    "पोर्टफोलिओ लपवला असला तरी शेवटचा प्रकाशित मजकूर आणि फोटो येथे परत आणा. मूळ फोटो आणि अप्रकाशित बदल ज्या उपकरणावर केले तिथेच राहतात.",
    "पोर्टफोलियो छिपा हो तब भी नवीनतम प्रकाशित सामग्री और तस्वीरें यहाँ लौटाएँ। मूल तस्वीरें और अप्रकाशित बदलाव उसी डिवाइस पर रहते हैं जहाँ वे बनाए गए थे।",
  ],
  restoreLatest: [
    "Restore latest publication",
    "शेवटचे प्रकाशन परत आणा",
    "नवीनतम प्रकाशन लौटाएँ",
  ],
  restoreFailed: [
    "Could not restore the publication. Your current draft is still available.",
    "प्रकाशन परत आणता आले नाही. तुमचा सध्याचा मसुदा उपलब्ध आहे.",
    "प्रकाशन वापस नहीं आ सका। आपका मौजूदा मसौदा अभी उपलब्ध है।",
  ],
  restoredDraft: [
    "Publication restored as a private draft. Review and approve projects before publishing an update.",
    "प्रकाशन खाजगी मसुदा म्हणून परत आले. नवे प्रकाशन करण्यापूर्वी प्रकल्प तपासा आणि मंजूर करा.",
    "प्रकाशन निजी मसौदे के रूप में वापस आया। अपडेट प्रकाशित करने से पहले प्रोजेक्ट की समीक्षा और स्वीकृति दें।",
  ],
  replaceLocalDraft: [
    "Open this draft and keep your current draft in the archive on this device?",
    "हा मसुदा उघडून सध्याचा मसुदा या उपकरणावरील संग्रहात ठेवायचा?",
    "यह मसौदा खोलें और मौजूदा मसौदा इस डिवाइस की संग्रह सूची में रखें?",
  ],
  archivedDrafts: [
    "Archived drafts on this device",
    "या उपकरणावरील संग्रहित मसुदे",
    "इस डिवाइस पर संग्रहित मसौदे",
  ],
  openArchivedDraft: [
    "Open archived draft",
    "संग्रहित मसुदा उघडा",
    "संग्रहित मसौदा खोलें",
  ],
  separateDraft: [
    "A separate draft is saved on this device. Choose whether to use it here.",
    "या उपकरणावर वेगळा मसुदा जतन केला आहे. तो इथे वापरायचा का ते ठरवा.",
    "इस डिवाइस पर एक अलग मसौदा सहेजा गया है। चुनें कि उसे यहाँ इस्तेमाल करना है या नहीं।",
  ],
  useUnbound: [
    "Use unbound draft",
    "जोडलेला नसलेला मसुदा वापरा",
    "बिना जुड़े मसौदे का इस्तेमाल करें",
  ],
  useLegacy: ["Use legacy draft", "जुना मसुदा वापरा", "पुराना मसौदा इस्तेमाल करें"],
  draftOpened: [
    "Local draft opened.",
    "या उपकरणावरील मसुदा उघडला.",
    "डिवाइस का मसौदा खुल गया।",
  ],
  retryDelete: [
    "Retry deleting stored content",
    "साठवलेला मजकूर हटवण्याचा पुन्हा प्रयत्न करा",
    "संग्रहीत सामग्री हटाने की फिर कोशिश करें",
  ],
} as const satisfies Record<string, Translations>;

export type TextKey = keyof typeof copy;
export const localeName = { en: "English", mr: "मराठी", hi: "हिन्दी" } as const;
const column = { en: 0, mr: 1, hi: 2 } as const;
export const textFor = (locale: Locale, key: TextKey) =>
  copy[key][column[locale]];

const categories = {
  plumbing: ["Plumbing", "प्लंबिंग", "प्लंबिंग"],
  painting: ["Painting", "रंगकाम", "रंगाई"],
  carpentry: ["Carpentry", "सुतारकाम", "बढ़ईगीरी"],
  electrical: ["Electrical", "विद्युत काम", "बिजली का काम"],
  "masonry-tiling": [
    "Masonry or tiling",
    "बांधकाम किंवा फरशीचे काम",
    "चिनाई या टाइल का काम",
  ],
  welding: ["Welding", "वेल्डिंग", "वेल्डिंग"],
  other: ["Other", "इतर", "अन्य"],
} as const satisfies Record<Category, Translations>;

const roles = {
  "carried-out": [
    "I carried out this work.",
    "मी हे काम केले.",
    "मैंने यह काम किया।",
  ],
  team: [
    "I worked with a team.",
    "मी संघासोबत काम केले.",
    "मैंने टीम के साथ काम किया।",
  ],
  assisted: ["I assisted.", "मी मदत केली.", "मैंने सहायता की।"],
} as const satisfies Record<ContributionRole, Translations>;

export const categoryText = (locale: Locale, category: Category) =>
  categories[category][column[locale]];
export const roleText = (locale: Locale, role: ContributionRole) =>
  roles[role][column[locale]];

const tags = {
  pipework: ["पाइपचे काम", "पाइप का काम"],
  sink: ["सिंक", "सिंक"],
  tap: ["नळ", "नल"],
  walls: ["भिंती", "दीवारें"],
  trim: ["कडा", "किनारे"],
  preparation: ["पूर्वतयारी", "तैयारी"],
  cabinets: ["कपाटे", "अलमारियाँ"],
  joinery: ["लाकडी जोडणी", "लकड़ी जोड़ना"],
  shelving: ["शेल्फ", "शेल्फ"],
  wiring: ["वायरिंग", "वायरिंग"],
  lighting: ["दिवे", "रोशनी"],
  outlets: ["सॉकेट", "सॉकेट"],
  tile: ["फरशी", "टाइल"],
  grout: ["ग्राउट", "ग्राउट"],
  masonry: ["बांधकाम", "चिनाई"],
  metalwork: ["धातुकाम", "धातु का काम"],
  welding: ["वेल्डिंग", "वेल्डिंग"],
  fabrication: ["धातूचे भाग बनवणे", "धातु के हिस्से बनाना"],
  maintenance: ["देखभाल", "रखरखाव"],
  installation: ["बसवणे", "लगाना"],
  assembly: ["जोडणी", "जोड़ना"],
} as const satisfies Record<TradeTag, readonly [mr: string, hi: string]>;

function isTradeTag(tag: string): tag is TradeTag {
  return Object.hasOwn(tags, tag);
}

export function tagText(locale: Locale, tag: string) {
  if (locale === "en") return tag.replaceAll("-", " ");
  return isTradeTag(tag) ? tags[tag][locale === "mr" ? 0 : 1] : tag;
}
