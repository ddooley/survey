<?xml version="1.0"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">

<!-- Structure -->

<xsl:template match="bailinfo">
<html xml="http://www.w3.org/1999/xhtml"> 
	<head>
	    <link rel="stylesheet" type="text/css" href="info_style.css"/>
		<script type="text/javascript">top.info_document=window;</script>
	</head>
	<body onscroll = "top.floatingCloseIcon(window)">
			<div id="iconClose" class="iconClose" onclick="top.floatingCloserIcon(window)">return</div>
	<form>
			<textarea id="holdtext" style="display:none;"></textarea>
		<xsl:apply-templates select="*"/>
		</form>
	</body>
	<script src="page_info.js"></script>
</html>
</xsl:template> 

  <!-- Prepend each header with an autoincrementing number. -->
  <xsl:template match="header">
    <div class="header"><xsl:apply-templates select="node()" /></div>
  </xsl:template> 
 
  <xsl:template match="footer">
    <div class="footer"><xsl:apply-templates select="node()" /></div>
  </xsl:template>
  
  <xsl:template match="help">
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
		
    <div class="help" onclick="reverseLookup('{$uid}')">
		 <xsl:attribute name="id">
			<xsl:value-of select='$uid'/>
		</xsl:attribute>
	    <div onclick="navSelectId(this)">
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
	</div>
  </xsl:template> 
  
 <!-- Help can pertain to questions or to answers; it triggers a) help content in help window; or b) appropriately highlighted sections of help document in main content window.  Positioned absolutely within div of surrounding question or answer.
  <xsl:template match="help">
    <img src="img/help_{@type}.gif" /><span class="help help_{@type}"><xsl:apply-templates select="node()" /></span>
  </xsl:template> 
 -->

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

<!-- other -->

  <!-- Copy attributes by default   -->
  <xsl:template match="@*">
    <xsl:copy-of select="." />
  </xsl:template>

</xsl:stylesheet>