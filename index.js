/* ===== MENU ===== */

var oldHierarchyIds = "0";

function menuRedraw(anItem) {
	var idArray = [];
	var topId = document.getElementById("menu");
	var current = anItem;
	current.className = "active";
	if (current.tagName == "A") {
		kidUl = current.parentNode.getElementsByTagName("ul");
		if (kidUl.length) { current = kidUl[0]; }
	}

	for (var x = 0; x < 10; x++) {
		current.style.display = "";
		if (current.tagName == "A") {
			current.className = "active";
		}
		idArray.unshift(current);
		if (current == topId) break;
		current = current.parentNode;
		if (!current) break;
	}

	var menuArray = topId.getElementsByTagName("li");
	for (var x = 0; x < menuArray.length; x++) {
		var found = 0;
		for (var y = 0; y < idArray.length; y++) {
			if (idArray[y] == menuArray[x]) { found = 1; break; }
		}
		if (found == 0 && menuArray[x].firstChild && menuArray[x].firstChild.className > "") {
			menuArray[x].firstChild.className = "";
		}
	}

	var menuArray = topId.getElementsByTagName("ul");
	for (var x = 0; x < menuArray.length; x++) {
		var found = 0;
		for (var y = 0; y < idArray.length; y++) {
			if (idArray[y] == menuArray[x]) { found = 1; break; }
		}
		if (found == 0) menuArray[x].style.display = "none";
	}
	return false;
}

function framePrint() {
	if (document.all) {
		document.content.focus(); document.content.print();
	} else {
		content_frame.focus(); content_frame.print();
	}
}


/* ===== BAIL FORM ===== */

var mousex = 0;
var mousey = 0;

function getMouseXY(e) {
	if (!e) e = window.event;
	if (e) {
		if (e.pageX || e.pageY) {
			mousex = e.pageX;
			mousey = e.pageY;
		} else if (e.clientX || e.clientY) {
			mousex = e.clientX + document.body.scrollLeft + document.documentElement.scrollLeft;
			mousey = e.clientY + document.body.scrollTop + document.documentElement.scrollTop;
		}
	}
}

document.onmousedown = getMouseXY;

function scrollNext(target, start, old) {
	var current = survey_document.scrollTop;
	if (!start) start = current;

	if (old != current) {
		if (!current) current = 0;
		if (target > current) {
			var half = (target - start) / 2;
			var progress = current - start + 1;
			if (progress > half) progress = 2 * half - progress;
			if (progress > 7) progress = 7;
			if (progress <= 0) {
				survey_document.scrollTop = target;
				return;
			}
			current1 = current + progress;
			if (target > current1) {
				survey_document.scrollTop = current1;
				setTimeout("scrollNext(" + target + "," + start + "," + current + ")", 20);
			}
		}
	}
}

// Called after survey HTML is injected (and again on reset).
function initPageBail() {
	bail_inputs = survey_document.getElementsByTagName("Input");

	doc_ids = [];
	var doc_divs = survey_document.querySelectorAll("div");
	for (var ptr = 0; ptr < doc_divs.length; ptr++) {
		var bailId = doc_divs[ptr];
		if (bailId.className == "id" && "show,hide,set".indexOf(bailId.type) != -1) {
			var idHelp = bailId.parentNode;
			if (idHelp.parentNode.className == "answer") {
				bailId.parentType = "answer";
				bailId.inputRef = idHelp.parentNode.childNodes[0];
			} else if (idHelp.parentNode.className.indexOf("question") == 0) {
				bailId.parentType = "question";
			}
			bailIdRef = bailId.innerText;
			if (doc_ids[bailIdRef]) {
				doc_ids[bailIdRef][doc_ids[bailIdRef].length] = bailId;
			} else { doc_ids[bailIdRef] = [bailId]; }
		}
	}

	var jir = document.getElementById("section_JIR");
	if (jir) {
		var jirdivs = jir.getElementsByTagName("div");
		for (var ptr = 0; ptr < jirdivs.length; ptr++) {
			var bailId = jirdivs[ptr];
			if (bailId.className.indexOf("answer") != -1) {
				if (bailId.parentNode.className.indexOf("visible") == -1 && bailId.className.indexOf("visible") == -1)
					bailId.style.display = "none";
			}
		}
	}
}

function showContent() {
	content_frame.style.visibility = "visible";
	survey_frame.style.visibility = "hidden";
	help_frame.style.visibility = "hidden";
	status_document.style.visibility = "hidden";
}

function checkIds() {}

function printSelection() {
	window.print();
}

function resetAll() {
	if (window.resetSurveyDocument) {
		window.resetSurveyDocument();
	} else {
		var f = survey_document.querySelector('form');
		if (f) f.reset();
	}
	updateStatus();
	return false;
}

function updateStatus() {
	var list = "status_release,status_stop,status_yd,status_adjourn,status_do,status_ro".split(",");
	for (var ptr = 1; ptr < list.length; ptr++) {
		var input = document.getElementById(list[ptr]);
		document.getElementById(list[ptr]).className = (input && (input.checked == true || input.selected == true)) ? "selected" : "";
	}
}

function showForm(section) {
	top.document.body.style.cursor = "wait";

	content_frame.style.visibility = 'hidden';
	survey_frame.style.visibility = 'visible';
	help_frame.style.visibility = "visible";
	status_document.style.visibility = "visible";

	var id = section + ",";
	var first_id = section.split(",")[0];
	menuRedraw(top.document.getElementById(first_id));

	var sections = survey_document.querySelectorAll("div");
	for (var ptr = 0; ptr < sections.length; ptr++) {
		if (sections[ptr].className == "section") {
			var section2 = sections[ptr];
			if (id == "section_all," || id.indexOf(section2.id + ",") != -1) {
				if (section2.style.display != "block") {
					section2.style.display = "block";
				}
			} else {
				if (sections[ptr].style.display != "none") sections[ptr].style.display = "none";
			}
		}
	}

	survey_document.scrollTop = 0;
	top.document.body.style.cursor = "";
	return false;
}

function doInput(anInput, autoScroll) {
	top.window.status = "";
	clearWin(help_document);

	var type = anInput.getAttribute("type");
	var aParent = anInput.parentNode;
	var inputArray = anInput.form.elements[anInput.name];

	if (type && type == "checkbox") {
		for (var ptr = 0; ptr < inputArray.length; ptr++) {
			if (inputArray[ptr].type == "radio") {
				if (inputArray[ptr].checked == true) {
					inputArray[ptr].checked = false;
				}
			}
		}
	}

	if (type && type == "radio") {
		for (var ptr = 0; ptr < inputArray.length; ptr++) {
			if (inputArray[ptr].type == "checkbox") {
				if (inputArray[ptr].checked == true) {
					inputArray[ptr].checked = false;
				}
			}
		}
	}

	for (var ptr = 0; ptr < inputArray.length; ptr++) {
		anitem = inputArray[ptr];
		if (anitem.checked == false) {
			clearSubordinates(anitem);
		}
	}

	if ("radio,checkbox".indexOf(type) > -1 && anInput.checked == true) {
		enableSubordinates(anInput);

		for (var ptr = 0; ptr < aParent.childNodes.length; ptr++) {
			var anode = aParent.childNodes[ptr];
			if (anode.className && anode.className.substring(0, 5) == "help ") {
				var aType = anode.className.split("_")[1];
				var divIds = anode.getElementsByTagName("div");
				var ids = "";
				var ref = "";
				for (var ptr1 = 0; ptr1 < divIds.length; ptr1++) {
					var ref = divIds[ptr1].innerHTML.replace(/^\s*|\s*$/g, "");
					if (ref.length) { if (ids == "") ids = ref; else ids += "," + ref; }
				}
				if (aType.length && "show,advice,alert,set,hide".indexOf(aType) > -1) {
					doAction(aType, ids);
				}
			}
		}
	}

	if ("radio,checkbox".indexOf(type) > -1) {
		var divIds = aParent.childNodes;
		for (var ptr = 0; ptr < divIds.length; ptr++) {
			if (divIds[ptr].className && divIds[ptr].className.indexOf("question") == 0) {
				divIds[ptr].style.display = "block";
			}
		}
	}

	if (autoScroll != false) {
		if (top.document.getElementById("autoscroll").checked) {
			questionScroll(anInput);
		}
	}

	var divs = anInput.parentNode.parentNode.getElementsByTagName("div");
	var doneArray = [];
	for (var ptr = 0; ptr < divs.length; ptr++) {
		var ref = divs[ptr];
		if (ref.className == "id" && "show,hide,set".indexOf(ref.type) != -1) {
			var ref_text = ref.innerText;
			if (!ref_text || doneArray[ref_text]) {}
			else {
				doneArray[ref_text] = true;
				var refElement = document.getElementById(ref_text);
				var refs = doc_ids[ref_text];
				if (refs) {
					var show = false;
					var hide = false;
					var setflag = false;
					for (var ptr2 = 0; ptr2 < refs.length; ptr2++) {
						var aref = refs[ptr2];
						var aninput = aref.inputRef;
						if (aninput && aninput.checked) {
							if (aref.type == "show") { show = true; break; }
							else if (aref.type == "hide") { hide = true; break; }
							else if (aref.type == "set") { setflag = true; break; }
						}
					}
					if (show == true) {
						divMakeVisible(survey_document, [ref_text]);
					} else if (hide == true) {
						if ("question,answer".indexOf(ref.parentType) != -1) {
							divMakeDisabled(survey_document, [ref_text]);
						} else {
							divMakeHidden(survey_document, [ref_text]);
						}
					} else if (setflag == true) {
						if (refElement) {
							if (!refElement.checked || refElement.checked != true) {
								refElement.checked = true;
							}
						}
						updateStatus();
					} else if (refElement) {
						var disPtr = refElement.className.indexOf(" disabled");
						if (disPtr != -1) {
							refElement.className = refElement.className.substring(0, disPtr);
							var inputs = refElement.getElementsByTagName("input");
							for (var ptr3 = 0; ptr3 < inputs.length; ptr3++) {
								inputs[ptr3].disabled = false;
								inputs[ptr3].checked = false;
							}
						}
						if (refElement.className.indexOf("summary") == 0) {
							divMakeHidden(survey_document, [ref_text]);
						}
						if (ref.type == "set") {
							refElement.checked = false;
							updateStatus();
						}
					}
				}
			}
		}
	}

	switch (anInput.id) {
		case "s1_ypsituationdone":
			if (checked("yp_notsafe,yp_vneedinfo,yp_notresident,yp_needhistory,yp_investigation,yp_mentalhealth") > 0) {
				doAction("advice", "help_8");
			}
			break;

		case "s1_moreinfodone":
			if (checked("s1_identity,s1_address,s1_immigration") > 0) {
				doAction("alert", "help_17");
			}
			break;

		case "s1_ydwarrantnoother":
			doAction("clear", "status_release,status_adjourn,status_do,status_ro");
			updateStatus();
			break;

		case "s1_benchwarrant":
			if (checked("s1_warrantnobail,s1_warrantbreach,s1_warrantfamily,s1_warrantnoshow") > 0)
				{ doAction("advice", "help_60"); }
			else doAction("set", "status_do");
			break;

		case "s1_warrantnoshow":
			if (checked("s1_youth")) doAction("show", "JIR_B9,JIR_C3");
			else doAction("show", "JIR_B1,JIR_B2,JIR_C2");
			break;

		case "s1_yesmultiple":
			if (checked("s1_newoffence,s1_unendorsed") == 2) {
				doAction("alert", "help_62");
				doAction("set", "status_do");
			}
			break;

		case "s1_yescriminalrec":
			if (checked("s1_newoffence")) {
				doAction("alert", "help_63");
			}
			break;

		case "s1_criminalcobreach":
			if (checked("s1_yescriminalrec,s1_newoffence")) {
				doAction("set", "status_do");
				doAction("alert", "help_67");
			}
			break;

		case "s1_criminalnoshow":
			if (checked("s1_criminalcobreach")) {
				doAction("set", "status_do");
			} else if (checked("s1_newoffence")) {
				if (checked("s1_youth")) {
					doAction("show", "JIR_B9,JIR_C3");
				} else doAction("show", "JIR_B2,JIR_C2");
			}
			break;

		case "s1_boundbyconditions":
			if (checked("s1_newoffence") && checked("s1_yescriminalrec,s1_criminalcobreach")) {
				doAction("set", "status_do");
			}
			break;

		case "s2_outside200":
			if (checked("s1_prevrelwsc,s1_benchwarrant") == 2) {
				doAction("alert", "help_36");
				doAction("set", "status_do");
				doAction("show", "JIR_4,JIR_8A,JIR_9.5,JIR_A,JIR_B4,JIR_B5,JIR_D1,JIR_D3,s2s_non200skip");
			} else {
				doAction("advice", "help_35");
				doAction("show", "s2s_non200");
			}
			break;

		case "s2_motivetoflee":
			if (checked("s1_prefrelwsc,s1_newoffence") == 2) {
				doAction("alert", "help_39");
				doAction("set", "status_do");
				doAction("show", "JIR_7A,JIR_9.5,s2s_fleemotivealready");
			} else {
				doAction("show", "s2s_fleemotive");
			}
			break;

		case "s3_latenearhome":
			if (checked("s1_youth")) { doAction("show", "JIR_L3,JIR_L4,JIR_L7"); }
			else { doAction("show", "JIR_L1A,JIR_L1B,JIR_L1C"); }
			break;

		case "status_do":
			if (checked("s1_mentalhealthyes")) {
				doAction("hide", "s2_qmentalhealth");
				doAction("show", "JIR_A,JIR_B2,JIR_B3,JIR_B6,JIR_B7,JIR_C,JIR_C2,JIR_O1,JIR_N");
			}
			doAction("show", "s3qrecent");
			break;
	}

	if (document.getElementById("status_adjourn").checked == true) doAction("show", "JIR_2A");
	if (document.getElementById("status_do").checked == true) doAction("show", "JIR_9");
	if (document.getElementById("status_ro").checked == true) doAction("show", "JIR_6");
	if (document.getElementById("status_do").checked == false && document.getElementById("status_adjourn").checked == false) doAction("show", "JIR_1,JIR_10");
}

function checked(inputs) {
	var ids = inputs.split(",");
	var counter = 0;
	for (var ptr = 0; ptr < ids.length; ptr++) {
		anInput = document.getElementById(ids[ptr]);
		if (anInput && anInput.checked) counter++;
	}
	return counter;
}

function questionScroll(anInput) {
	if (!bail_inputs || !bail_inputs.length) return;
	for (var ptr = 0; ptr < bail_inputs.length - 1; ptr++) {
		if (anInput == bail_inputs[ptr]) {
			ptr = ptr + 1;
			if (anInput.type == "radio") {
				while (ptr < bail_inputs.length - 1 &&
					(bail_inputs[ptr].name == anInput.name && bail_inputs[ptr].type == "radio")) {
					ptr = ptr + 1;
				}
				while (ptr < bail_inputs.length - 1 && bail_inputs[ptr].type == "radio") {
					startinput = document.forms[0] && document.forms[0].elements[bail_inputs[ptr].name];
					if (startinput && startinput.length) {
						if (startinput[0].id != bail_inputs[ptr].id || bail_inputs[ptr].disabled == true) {
							ptr = ptr + 1;
						} else break;
					} else break;
				}
				while (ptr < bail_inputs.length - 1 && bail_inputs[ptr].disabled == true) {
					ptr = ptr + 1;
				}
			}
			var target = bail_inputs[ptr].offsetTop;
			var current = survey_document.scrollTop;
			wander = mousey - current - 220;
			if (Math.abs(wander) > 100) wander = wander / 10;
			else wander = 0;
			if (target > 0) { scrollNext(target - mousey + current + 10 + wander); }

			// Highlight the target question while scrolling to it
			var qDiv = bail_inputs[ptr].parentNode;
			while (qDiv && qDiv.className && qDiv.className.indexOf('question') !== 0) {
				qDiv = qDiv.parentNode;
			}
			if (qDiv) {
				qDiv.classList.add('highlighted');
				setTimeout(function() { qDiv.classList.remove('highlighted'); }, 600);
			}
			break;
		}
	}
}

function getSubordinates(anInput) {
	var divs = anInput.parentNode.getElementsByTagName("div");
	var inputArray = new Array();
	for (var ptr = 0; ptr < divs.length; ptr++) {
		if (divs[ptr].className == "answer") {
			inputArray = inputArray.concat(divs[ptr].getElementsByTagName("input"));
		}
	}
	return inputArray;
}

function enableSubordinates(anInput) {
	var myinputs = getSubordinates(anInput);
	for (var ptr = 0; ptr < myinputs.length; ptr++) {
		myinputs[ptr][0].disabled = false;
	}
	subQuestions = anInput.parentNode.childNodes;
	for (var ptr2 = 0; ptr2 < subQuestions.length; ptr2++) {
		aQuestion = subQuestions[ptr2];
		if (aQuestion.className && aQuestion.className.indexOf("question") == 0 && aQuestion.className.indexOf(" disabled") != -1) {
			aQuestion.className = "question";
		}
	}
}

function clearSubordinates(anInput) {
	var myinputs = getSubordinates(anInput);
	for (var ptr = 0; ptr < myinputs.length; ptr++) {
		var aninput = myinputs[ptr][0];
		if ("radio,checkbox".indexOf(aninput.type) > -1) {
			aninput.checked = "";
		}
		aninput.disabled = true;
		subQuestions = anInput.parentNode.childNodes;
		for (var ptr2 = 0; ptr2 < subQuestions.length; ptr2++) {
			aQuestion = subQuestions[ptr2];
			if (aQuestion.className && aQuestion.className.indexOf("question") == 0 && aQuestion.className.indexOf(" disabled") == -1) {
				aQuestion.className += " disabled";
			}
		}
	}
}

function divMakeVisible(win, myList) {
	for (var ptr = 0; ptr < myList.length; ptr++) {
		var anitem = myList[ptr];
		if (anitem.length) {
			var i = win.document ? win.document.getElementById(anitem) : document.getElementById(anitem);
			if (i) {
				while (i != null && i != "undefined" && i.className != "section") {
					if (i && i.style && i.style.display != "block") i.style.display = "block";
					i = i.parentNode;
				}
			} else alert("Unable to find and show reference '" + anitem + "'");
		}
	}
}

function divMakeHidden(win, myList) {
	for (var ptr = 0; ptr < myList.length; ptr++) {
		var anitem = myList[ptr];
		if (anitem.length) {
			var i = win.document ? win.document.getElementById(anitem) : document.getElementById(anitem);
			if (i) {
				if (i.style && i.style.display != "none") {
					i.style.display = "none";
				}
			} else alert("Unable to find and hide reference '" + anitem + "'");
		}
	}
}

function divMakeDisabled(win, myList) {
	for (var ptr = 0; ptr < myList.length; ptr++) {
		var anitem = myList[ptr];
		if (anitem.length) {
			var i = win.document ? win.document.getElementById(anitem) : document.getElementById(anitem);
			if (i) {
				if (i.className.indexOf("disabled") == -1) {
					i.className = i.className + " disabled";
					if (i.type && "radio,checkbox".indexOf(i.type) > -1) {
						i.checked = "";
						i.disabled = true;
					}
					var kidInputs = i.getElementsByTagName("input");
					for (var ptr1 = 0; ptr1 < kidInputs.length; ptr1++) {
						i = kidInputs[ptr1];
						if (i.type && "radio,checkbox".indexOf(i.type) > -1) {
							i.checked = "";
							i.disabled = true;
						}
					}
				}
			} else alert("Unable to find and disable reference '" + anitem + "'");
		}
	}
}

function doAction(helpType, helpItems) {
	var win = help_document;

	if (helpItems == "") return;
	top.window.status += helpType + ":" + helpItems + ". ";

	var myList = helpItems.split(",");
	var helpColor = "";

	switch (helpType) {
		case "alert":
			helpColor = "red";
			break;
		case "advice":
			helpColor = "orange";
			break;
		case "":
		case "info":
			helpColor = "lightblue";
			break;
		case "show":
			return false;
		case "hide":
			return false;
		case "set":
			for (var ptr = 0; ptr < myList.length; ptr++) {
				var anitem = myList[ptr];
				if (anitem.length) {
					var i = top.document.getElementById(anitem);
					if (i) {
						i.className = "highlighted";
						setTimeout('top.document.getElementById("' + anitem + '").className="selected"', 1000);
					}
				}
			}
			return false;
		case "clear":
			for (var ptr = 0; ptr < myList.length; ptr++) {
				var anitem = myList[ptr];
				if (anitem.length) {
					var i = document.getElementById(anitem);
					if (i) {
						if (i.checked && i.checked == true) { i.checked = false; }
						i.className = "";
					}
				}
			}
			return false;
		case "document":
			win = info_document;
			win.scrollTop = 0;
			var iconClose = document.getElementById('iconClose');
			if (iconClose) iconClose.style.top = 0;
			content_frame.style.visibility = "hidden";
			survey_frame.style.visibility = "hidden";
			info_frame.style.visibility = "visible";
			break;
		default:
			return false;
	}

	clearWin(win, helpItems);
	divMakeVisible(win, myList);
	if (win.document) win.document.body.style.backgroundColor = helpColor;
	else win.style.backgroundColor = helpColor;
	return false;
}

function clearWin(win, helpItems) {
	var divs = win.document ? win.document.getElementsByTagName("div") : win.querySelectorAll("div");
	for (var ptr = divs.length - 1; ptr > -1; ptr--) {
		if (divs[ptr].id.length && divs[ptr].id != "iconClose" && (!helpItems || helpItems.indexOf(divs[ptr].id + ",") == -1) && divs[ptr].style.display != "none") {
			divs[ptr].style.display = "none";
		}
	}
	if (win.document) win.document.body.style.backgroundColor = '';
	else win.style.backgroundColor = '';
}

function reverseLookup(HTMLid) {}

function clickNode(myInput, HTMLid) {}

function navJump(HTMLid) {
	var myId = HTMLid.nextSibling.innerText;
	if (myId) { var myE = document.getElementById(myId); if (myE) myE.focus(); }
}

function navSelectId(adiv) {}

function navDeselectId(adivId) {}

function navSetId(navElement) {}

function floatingCloseIcon(win) {
	var current = win.scrollTop;
	var iconEl = document.getElementById('iconClose');
	if (iconEl) iconEl.style.top = current + "px";
}

function floatingCloserIcon(win) {
	survey_frame.style.visibility = 'visible';
	info_frame.style.visibility = 'hidden';
}

function loadContent(url) {
	fetch(url)
		.then(function(r) { return r.text(); })
		.then(function(html) {
			var parser = new DOMParser();
			var doc = parser.parseFromString(html, 'text/html');
			content_frame.innerHTML = doc.body.innerHTML;
			showContent();
		});
}


/* ===== DOM SETUP ===== */

var content_frame = document.getElementById('content');
var survey_frame  = document.getElementById('survey_document');
var info_frame    = document.getElementById('info_document');
var help_frame    = document.getElementById('help_document');
var status_document = document.getElementById('status_document');
help_document   = help_frame;
survey_document = survey_frame;
info_document   = info_frame;

showContent();
menuRedraw(document.getElementById("introduction"));
loadContent('content.html');


/* ===== XML/XSLT LOADER =====
 * Loads {name}_document.xml + {name}_stylesheet.xsl into div#{name}_document.
 * options.utf16  — decode the XML file as UTF-16 if BOM detected (default: false)
 * options.onLoad — callback(div, bodyHtml) called after innerHTML is set
 */
async function loadXmlDoc(name, options) {
	options = options || {};
	var divId   = name + '_document';
	var xmlFile = divId + '.xml';
	var xslFile = name + '_stylesheet.xsl';

	var decode = function(buf) {
		var b = new Uint8Array(buf);
		var isUtf16 = (b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF);
		return new TextDecoder(isUtf16 ? 'utf-16' : 'utf-8').decode(buf);
	};

	var fetchXml = options.utf16
		? fetch(xmlFile).then(function(r) { return r.arrayBuffer(); }).then(decode)
		: fetch(xmlFile).then(function(r) { return r.text(); });

	var parts = await Promise.all([fetchXml, fetch(xslFile).then(function(r) { return r.text(); })]);
	var xmlText = parts[0], xslText = parts[1];

	var parser = new DOMParser();
	var xmlDoc = parser.parseFromString(xmlText, 'text/xml');
	var xslDoc = parser.parseFromString(xslText, 'text/xml');
	var bodyHtml;

	if (typeof XSLTProcessor !== 'undefined') {
		var processor = new XSLTProcessor();
		processor.importStylesheet(xslDoc);
		var resultDoc = processor.transformToDocument(xmlDoc);
		var bodyEl = resultDoc.body || resultDoc.querySelector('body');
		bodyHtml = bodyEl ? bodyEl.innerHTML : '';
	} else {
		var xsltMod = await import('https://esm.sh/xslt-processor');
		var html = await new xsltMod.Xslt().xsltProcess(
			new xsltMod.XmlParser().xmlParse(xmlText),
			new xsltMod.XmlParser().xmlParse(xslText)
		);
		bodyHtml = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
	}

	var div = document.getElementById(divId);
	div.innerHTML = bodyHtml;
	window[divId] = div;

	if (options.onLoad) options.onLoad(div, bodyHtml);
}

loadXmlDoc('help', { utf16: true, onLoad: function(div) {
	clearWin(div);
}});

loadXmlDoc('info', { utf16: true, onLoad: function(div) {
	div.addEventListener('scroll', function() { floatingCloseIcon(div); });
}});

loadXmlDoc('survey', { onLoad: function(div, bodyHtml) {
	initPageBail();
	window.resetSurveyDocument = function() {
		div.innerHTML = bodyHtml;
		initPageBail();
		updateStatus();
	};
}});
