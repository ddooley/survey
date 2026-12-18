<?xml version="1.0"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">

<!-- Structure -->

  <xsl:template match="bailapplication">
<html xml="http://www.w3.org/1999/xhtml" xml:lang="en"> 
	<head>
	    <link rel="stylesheet" type="text/css" href="bail_style.css"/>
		<script type="text/javascript">top.bail_document=window;</script>
	</head>
	<body>
		<form>
			<textarea id="holdtext" style="display:none;"></textarea>
		<xsl:apply-templates select="*"/>
		</form>
	</body>
	<script src="page_bail.js"></script>
	<script for = "window" event = "onbeforeunload" language="JavaScript" type="text/javascript">
event.returnValue = "RESETTING, REFRESHING or NAVIGATING away from the form \nwill cause ALL your answer selections to be forgotten.";
</script>  

</html>
  </xsl:template> 

  <!-- Prepend each header with an autoincrementing number. -->
  <xsl:template match="header">
    <xsl:apply-templates select="node()" /><div style="float:right"><a href="#" onclick="window.print();">print</a></div>
  </xsl:template> 
 
  <xsl:template match="title">
    <h1><xsl:apply-templates select="node()" /></h1>
  </xsl:template> 
  
  <xsl:template match="footer">
    <div class="footer"><xsl:apply-templates select="node()" /></div>
  </xsl:template>
  

  <xsl:template match="section">
      <xsl:variable name="uid">
    	<xsl:choose>
		<xsl:when test="string-length(@id)">
			<xsl:value-of select='@id' />
 		</xsl:when>
		<xsl:otherwise>
			<xsl:value-of select='generate-id()' />		
		</xsl:otherwise>
		</xsl:choose>
    </xsl:variable>
	<!-- PROCESSING DIRECTIVE: DON'T INCLUDE " onclick="reverseLookup('{$uid}')"" ? -->
    <div class="section">
		 <xsl:attribute name="id">
			<xsl:value-of select='$uid'/>
		</xsl:attribute>
	    <div onclick="top.navSelectId(this)">
			<xsl:attribute name="class">
				<xsl:choose>
				<xsl:when test="string-length(@id)">
					<xsl:value-of select='"itemId"'/>
		 		</xsl:when>
				<xsl:otherwise>
					<xsl:value-of select='"itemIdOff"'/>
				</xsl:otherwise>
				</xsl:choose>
			</xsl:attribute>
			<xsl:value-of select='$uid' />
		</div>  
		<a name="{@id}" /><xsl:apply-templates select="node()" />
		<!--
		<xsl:if test="not (position()=last())"> 
               <a href="#" onclick="top.showForm(this.parentNode.nextSibling.id);return false">Continue to next section...</a><br /><br /> 
          </xsl:if>
		  -->
	</div>

  </xsl:template> 
  
  <xsl:template match="section/header">
    <div class="header"><h6><xsl:apply-templates select="node()" /></h6></div>
  </xsl:template> 
 
  <xsl:template match="section/title">
    <h2><xsl:apply-templates select="node()" /></h2>
  </xsl:template> 
  
  
  <xsl:template match="section/subsection">
      <xsl:variable name="uid">
    	<xsl:choose>
		<xsl:when test="string-length(@id)">
			<xsl:value-of select='@id' />
 		</xsl:when>
		<xsl:otherwise>
			<xsl:value-of select='generate-id()' />		
		</xsl:otherwise>
	</xsl:choose>
    </xsl:variable>
	<!-- DON'T INCLUDE  onclick="reverseLookup('{$uid}')" -->
	<div class="subsection">
		 <xsl:attribute name="id">
			<xsl:value-of select='$uid'/>
		</xsl:attribute>
	    <div onclick="top.navSelectId(this)">
			<xsl:attribute name="class">
				<xsl:choose>
				<xsl:when test="string-length(@id)">
					<xsl:value-of select='"itemId"'/>
		 		</xsl:when>
				<xsl:otherwise>
					<xsl:value-of select='"itemIdOff"'/>
				</xsl:otherwise>
				</xsl:choose>
			</xsl:attribute>
			<xsl:value-of select='$uid' />
		</div>  
		<!-- must continue numbering from previous item/sibling. 
		(<xsl:number format="A"/>)-->
		<xsl:apply-templates select="node()" />
	</div>

  </xsl:template>  
  
  <!-- Unique id's will be useful.  However, must be impervious to moving around in doc.
  Reassigned on reload, so giving each question & particular radio buttons ID's should work. -->
  <xsl:template match="question">
      <xsl:variable name="uid">
    	<xsl:choose>
		<xsl:when test="string-length(@id)">
			<xsl:value-of select='@id' />
 		</xsl:when>
		<xsl:otherwise>
			<xsl:value-of select='generate-id()' />		
		</xsl:otherwise>
	</xsl:choose>
    </xsl:variable>
	
	<div><!-- DONT INCLUDE  onclick="reverseLookup('{$uid}')" -->
		 <xsl:attribute name="id">
			<xsl:value-of select='$uid'/>
		</xsl:attribute>
		
		
		<!--CSS Class can be just "question" or "question somestyle" -->
		<xsl:attribute name="class">
			<xsl:choose>
				<xsl:when test="string-length(@class)">
					<xsl:value-of select='concat("question ",@class)'/>
		 		</xsl:when>
				<xsl:otherwise>
					<xsl:value-of select='"question"'/>
				</xsl:otherwise>
				</xsl:choose>
		</xsl:attribute>

		
	    <div onclick="top.navSelectId(this)">
			<xsl:attribute name="class">
				<xsl:choose>
				<xsl:when test="string-length(@id)">
					<xsl:value-of select='"itemId"'/>
		 		</xsl:when>
				<xsl:otherwise>
					<xsl:value-of select='"itemIdOff"'/>
				</xsl:otherwise>
				</xsl:choose>
			</xsl:attribute>
			<xsl:value-of select='$uid' />
		</div>  
		<!-- must do float left, or later on float-right will still land help icons 1 row down. -->
		<!--
			<xsl:if test="string-length(./paragraph/text())">
				<div class="indexId"><xsl:number format="1"/>. </div>
			</xsl:if>
		-->
			<div class="indexId"><xsl:number format="1"/>. </div>
		<xsl:apply-templates select="node()" />
	</div>

  </xsl:template> 

  <!-- Name will be question's ID.  This will also respond to selected state of item; it will have its own unique id, if needed. -->
  
  <xsl:template match="answer">
    <div class="answer">

<!-- Type of input inherited from parent element, unless it has its own type is > "" -->
	<xsl:variable name="type">
		<xsl:choose>
			<xsl:when test="string-length(@type)">
				<xsl:value-of select='@type'/>
	 		</xsl:when>
			<xsl:when test="string-length(../@type)">
				<xsl:value-of select='../@type'/>
	 		</xsl:when>
			<xsl:otherwise>
				<xsl:value-of select='"radio"'/>
			</xsl:otherwise>
			</xsl:choose>
	</xsl:variable>

	<!--CSS Class can be e.g. "hidden" -->
	<xsl:attribute name="class">
		<xsl:choose>
			<xsl:when test="string-length(@class)">
				<xsl:value-of select='concat("answer ",@class)'/>
			</xsl:when>
			<xsl:otherwise>
				<xsl:value-of select='"answer"'/>
			</xsl:otherwise>
			</xsl:choose>
	</xsl:attribute>
	
	<!-- future: just pass all help id structure through... -->	 
  	<input type="{$type}" onclick="top.doInput(this)" class="inputInset"><!-- for offsetting checkboxes -->
	<!-- For radio & checkbox items, name of a form input is derived from parent element's id, for grouping; otherwise it is = id  -->
	<xsl:attribute name="name">
		<xsl:value-of select='../@id'/>
	</xsl:attribute>

	<!-- need value="" at least in order to be clickable.
	<xsl:attribute name="value">
		 
	</xsl:attribute>
	-->
	<!-- Text fields & textarea get value directly .  RADIO, OPTION & CHECKBOX SHOULD TOO-->
	<xsl:if test="$type='text'">
		<xsl:attribute name="value">
			<xsl:value-of select='@value'/>
		</xsl:attribute>
	</xsl:if>
	
	<!-- buttons receive their label from <value>tag</value>-->
	<xsl:if test="$type='button'">
		<xsl:attribute name="value">
			<xsl:value-of select='./value/text()'/>
		</xsl:attribute>
	</xsl:if>
	
	<xsl:attribute name="id">
		<xsl:value-of select='@id' />
	</xsl:attribute>
	<xsl:if test="$type='radio' or $type='checkbox'">
		<xsl:if test="@state='true'">
			<xsl:attribute name="checked">
				<xsl:value-of select='checked'/>
			</xsl:attribute>
		</xsl:if>
	</xsl:if>
	
	</input><xsl:apply-templates select="node()" />

    </div>
	
  </xsl:template> 
 
<xsl:template match="value">
    <span class="value"><img src="img/icon_value.gif" /><xsl:apply-templates select="node()"/></span>
</xsl:template> 

<xsl:template match="code">
    <div class="code"><img src="img/icon_code_.gif" /><xsl:apply-templates select="node()"/></div>
</xsl:template> 

<xsl:template match="outcome">
	<div class="outcome"><img src="img/icon_outcome.gif" /><xsl:value-of select='@type'/><xsl:apply-templates select="node()"/></div>
</xsl:template> 

<xsl:template match="id"><!-- '{node()}'  NORMALIZE-SPACE used to clip space from ids if it leaked through. -->
	<xsl:variable name="type">
		<xsl:choose>
			<xsl:when test="string-length(../@type)">
				<xsl:value-of select='../@type'/>
	 		</xsl:when>
			<xsl:otherwise>
				<xsl:value-of select='"info"'/>
			</xsl:otherwise>
			</xsl:choose>
	</xsl:variable>
	<img src="img/icon_id.gif" onclick="top.navJump(this)" class="idImg" /><div class="id" onclick="top.navSetId(this)" type="{$type}" parentType=""><xsl:value-of select="normalize-space(text())"/></div>
</xsl:template>

<xsl:template match="summary">
  
	 <xsl:variable name="uid">
	    	<xsl:choose>
			<xsl:when test="string-length(@id)">
				<xsl:value-of select='@id' />
	 		</xsl:when>
			<xsl:otherwise>
				<xsl:value-of select='generate-id()' />		
			</xsl:otherwise>
		</xsl:choose>
	    </xsl:variable>
	<!-- <a name="{$uid}"></a> -->
	
	 <div onclick="top.navSelectId(this)">
		<xsl:attribute name="class">
			<xsl:choose>
			<xsl:when test="string-length(@id)">
				<xsl:value-of select='"itemId"'/>
	 		</xsl:when>
			<xsl:otherwise>
				<xsl:value-of select='"itemIdOff"'/>
			</xsl:otherwise>
			</xsl:choose>
		</xsl:attribute>
		<xsl:value-of select='$uid' />
		</div>  

	<div class="summary"><!-- DONT INCLUDE onclick="reverseLookup('{$uid}')" -->
		<xsl:attribute name="id">
			<xsl:value-of select='$uid' />
		</xsl:attribute>
		<xsl:apply-templates select="node()"/>
	</div>
</xsl:template> 

 <!-- Help can pertain to questions or to answers; it triggers a) help content in help window; or b) appropriately highlighted sections of help document in main content window.  Positioned absolutely within div of surrounding question or answer.
-->
  <xsl:template match="help">
  	<!-- get all inner <help>...</help>values, and place in comma delimited list for onclick function.-->
	 <xsl:variable name="helpIds">
	 	<xsl:for-each select="id"><xsl:value-of select='normalize-space(text())' />,</xsl:for-each>
	 </xsl:variable>
		<!-- only show image for document and info type items. 		-->
		<xsl:choose>
			<xsl:when test="@type='document' or @type='info' or string-length(@type)=0">
				<div class="help help_{@type}" onclick="top.doAction('{@type}','{$helpIds}')" >
					<xsl:apply-templates select="node()" />
				</div>
	 		</xsl:when>
			<xsl:otherwise>
			<!-- no on-click action for this type of element-->
			<div class="help help_{@type}">
				<xsl:apply-templates select="node()" />
			</div>
			</xsl:otherwise>
		</xsl:choose>
			
		
  </xsl:template> 

  <xsl:template match="section/footer">
    <div class="footer"><xsl:apply-templates select="node()" /></div>
  </xsl:template>

<!-- div style="display:inline;" -->
  <xsl:template match="paragraph">
    <p><xsl:apply-templates select="node()"/></p>
  </xsl:template> 

<!-- Render inline elements -->

  <xsl:template match="strong">
    <b><xsl:apply-templates select="node()"/></b>
  </xsl:template> 
  
  <xsl:template match="emphasis">
    <i><xsl:apply-templates select="node()"/></i>
  </xsl:template> 

  <xsl:template match="subscript">
    <sub><xsl:apply-templates select="node()"/></sub>
  </xsl:template> 
  
  <xsl:template match="superscript">
    <sup><xsl:apply-templates select="node()"/></sup>
  </xsl:template> 

  <xsl:template match="linebreak">
    <br/>
  </xsl:template> 

  <xsl:template match="link">
    <a><xsl:apply-templates select="@*|node()"/></a>
  </xsl:template> 

<!-- Render lists -->

  <xsl:template match="unorderedlist">
    <ul><xsl:apply-templates select="item"/></ul>
  </xsl:template> 

  <xsl:template match="orderedlist">
    <ol><xsl:apply-templates select="item"/></ol>
  </xsl:template> 

  <xsl:template match="item">
    <li><xsl:apply-templates select="node()"/></li>
  </xsl:template> 

  
    <xsl:template match="image">
    <img src="{@src}">
      <xsl:if test="@width"><xsl:attribute name="width"><xsl:value-of select="@width" /></xsl:attribute></xsl:if>
      <xsl:if test="@height"><xsl:attribute name="height"><xsl:value-of select="@height" /></xsl:attribute></xsl:if>
      <xsl:if test="@align"><xsl:attribute name="align"><xsl:value-of select="@align" /></xsl:attribute></xsl:if>
    </img>
  </xsl:template> 
  
  <!-- Render table -->

  <xsl:template match="table">
      <table border="0" width="{@width}">
        <xsl:copy-of select="@cellpadding"/>
        <xsl:attribute name="class">
          <xsl:choose>
            <xsl:when test="@color">color_<xsl:value-of select="@color" /></xsl:when>
            <xsl:otherwise>color_grey</xsl:otherwise>
          </xsl:choose>
          <xsl:choose>
            <xsl:when test="@border"> border_<xsl:value-of select="@border" /></xsl:when>
            <xsl:otherwise> border_no</xsl:otherwise>
          </xsl:choose>
        </xsl:attribute>
        
        <!-- Default the cellpadding attribute to 0. -->
        <xsl:choose>
          <xsl:when test="@cellspacing">
            <xsl:copy-of select="@cellspacing"/>
          </xsl:when>
          <xsl:otherwise>
            <xsl:attribute name="cellspacing">0</xsl:attribute>
          </xsl:otherwise>
        </xsl:choose>
        
        <xsl:apply-templates select="caption|tbody"/>
      </table>
  </xsl:template>

  <xsl:template match="tbody">
    <tbody>
      <xsl:attribute name="class">
        <xsl:text>rowcoloring_</xsl:text><xsl:choose><xsl:when test="../@alternaterowcolor='true' or ../@alternaterowcolor='1'">alternate</xsl:when><xsl:otherwise>normal</xsl:otherwise></xsl:choose>
      </xsl:attribute>

      <xsl:apply-templates select="tr"/>
    </tbody>
  </xsl:template>

  <xsl:template match="tr">
    <tr>
      <!-- Add an even or odd class to each row so we can alternate the row colors. -->
      <xsl:attribute name="class">
        <xsl:choose>
          <xsl:when test="position() mod 2 = 1">evenorodd_odd</xsl:when>
          <xsl:otherwise>evenorodd_even</xsl:otherwise>
        </xsl:choose>
      </xsl:attribute>

      <xsl:apply-templates select="td|th"/>
    </tr>
  </xsl:template>

  <xsl:template match="td|th">
    <xsl:element name="{local-name()}">
      <xsl:copy-of select="@rowspan"/>
      <xsl:copy-of select="@colspan"/>
      <xsl:copy-of select="@bgcolor"/>
      <xsl:attribute name="valign">top</xsl:attribute>
      <xsl:apply-templates select="node()"/>
    </xsl:element>
  </xsl:template>
  
<!-- other -->

  <!-- Copy attributes by default   -->
  <xsl:template match="@*">
    <xsl:copy-of select="." />
  </xsl:template>

</xsl:stylesheet>