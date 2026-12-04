/* list of generic data types

// Numeric      min                         max
tinyint	        0	                        255
smallint        -32,768	                    32,767
integer	        -2,147,483,648              2,147,483,647
bigint	        -9,223,372,036,854,775,808  9,223,372,036,854,775,807
decimal	        -10^38 +1	                10^38 -1
numeric	        -10^38 +1	                10^38 -1
float	        -3.40E + 38	                3.40E + 38
double	        -1.79E + 308	            1.79E + 308

// Boolean
boolean         true, yes, on, 1            false, no, off, 0

// Monetary
money           

// Date/Time
date	        Stores date in the format YYYY-MM-DD
time	        Stores time in the format HH:MI:SS
timetz          Stores time in the format HH:MI:SS, with time zone
datetime	    Stores date and time information in the format YYYY-MM-DD HH:MI:SS
timestamp	    Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss
timestamptz     Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss, with time zone

// Character
char	        Fixed length with maximum length of 8000 characters
varchar	        Variable length storage with maximum length of 8000 characters
longvarchar     Variable length storage with maximum size of 2GB data
clob            4GB
nchar	        Fixed length with maximum length of 4000 characters
nvarchar	    Variable length storage with maximum length of 4000 characters
nlongvarchar    Variable length storage with maximum size of 1GB data
nclob           4GB

// Binary
binary	        Fixed length with maximum length of 8,000 bytes
varbinary   	Variable length storage with maximum length of 8,000 bytes
longvarbinary	Variable length storage with maximum size of 2GB data
blob	        4GB binary data

// Miscellaneous
xml	            for storing xml data
json	        for storing JSON data
guid            Globally unique identifier
//array ?       (offered in SQL99) is fixed-length and ordered collection of elements

// geotypes ?

// default timestamp and schema
current_timestamp
public          Oracle has no default schema.

*/

// only add a regex when the types are different!
var DataTypeConverter = {
    MATCH: 0,
    REPLACE: 1,
    SQLServer_to_Generic: [
    // Numeric 
        [/"int"/ig,                             '"integer"'],
        [/"float"/ig,                           '"double"'],
        [/"real"/ig,                            '"float"'],
    // Boolean
        [/"bit"/ig,                             '"boolean"'],
    // Monetairy 
        [/"smallmoney"/ig,                      '"money"'],  
    // Date/Time
        [/"smalldatetime"/ig,                   '"datetime"'],
        [/"datetime"/ig,                        '"timestamp"'],
        [/"datetime2\(([0-9]+)\)"/ig,           '"timestamp($1)"'],
        [/"datetime2"/ig,                       '"timestamp"'],                
        [/"datetimeoffset\(([0-9]+)\)"/ig,      '"timestamptz($1)"'],
        [/"datetimeoffset"/ig,                  '"timestamptz"'],     
    // Character
        [/"varchar\(max\)"/ig,                  '"longvarchar"'],   
        [/"text"/ig,                            '"longvarchar"'],   
        [/"nvarchar\(max\)"/ig,                 '"nlongvarchar"'],   
        [/"ntext"/ig,                           '"nlongvarchar"'],
    // Binary   
        [/"varbinary\(max\)"/ig,                '"longvarbinary"'],
        [/"image"/ig,                           '"longvarbinary"'], 
    // Miscellaneous
        [/"uniqueidentifier"/ig,                '"guid"'],
    // default timestamp and capsule      
        [/"sysdatetime\(\)"/ig,                 '"current_timestamp"'],
        [/"dbo"/ig,                             '"public"']             
    ],
    Generic_to_SQLServer: [
    // Numeric  
        //tinyint	                            0	                        255
        //smallint                              -32,768	                    32,767
        [/"integer"/ig,                         '"int"'],
        //bigint	                            -9,223,372,036,854,775,808  9,223,372,036,854,775,807
        //decimal	                            -10^38 +1	                10^38 -1
        //numeric	                            -10^38 +1	                10^38 -1   
        [/"float"/ig,                           '"real"'],
        [/"double"/ig,                          '"float"'], 
    // Boolean
        [/"boolean"/ig,                         '"bit"'],
    // Date/Time
        //date	                                Stores date in the format YYYY-MM-DD
        [/"timetz\(([0-9]+)\)"/ig,              '"time($1)"'], 
        [/"timetz"/ig,                          '"time"'],
        //datetime	                            Stores date and time information in the format YYYY-MM-DD HH:MI:SS
        [/"timestamp\(([0-7]+)\)"/ig,           '"datetime2($1)"'], 
        [/"timestamp\(([8-9]+)\)"/ig,           '"datetime2"'],            
        [/"timestamp"/ig,                       '"datetime2"'],
        [/"timestamptz\(([0-7]+)\)"/ig,         '"datetimeoffset($1)"'],
        [/"timestamptz\(([8-9]+)\)"/ig,         '"datetimeoffset"'],        
        [/"timestamptz"/ig,                     '"datetimeoffset"'],
    // Character
        //char	                                Fixed length with maximum length of 8000 characters
        //varchar	                            Variable length storage with maximum length of 8000 characters
        [/"longvarchar"/ig,                     '"varchar(max)"'], 
        [/"clob"/ig,                            '"varchar(max)"'], 
        //nchar	                                Fixed length with maximum length of 4000 characters
        //nvarchar	                            Variable length storage with maximum length of 4000 characters        
        [/"nlongvarchar"/ig,                    '"nvarchar(max)"'], 
        [/"nclob"/ig,                           '"nvarchar(max)"'],   
    // Binary
        //binary	                            Fixed length with maximum length of 8,000 bytes
        //varbinary   	                        Variable length storage with maximum length of 8,000 bytes
        [/"longvarbinary"/ig,                   '"varbinary(max)"'],
        [/"blob"/ig,                            '"varbinary(max)"'],       
    // Miscellaneous
        //xml	                                for storing xml data
        [/"json"/ig,                            '"nvarchar(max)"'], // add CHECK (ISJSON(jsonColumn)>0) !   
        [/"guid"/ig,                            '"uniqueidentifier"'],
    // default timestamp and capsule    
        [/"current_timestamp"/ig,               '"sysdatetime()"'],
        [/"public"/ig,                          '"dbo"']    
        //[/"[a-z]+[\([0-9]+\)]?\s+array(\[([0-9]*)?\])?"/ig, '"varbinary(max)"'], // convert to table or sting delimited?   
    ], 
    Generic_to_Oracle: [
    // Numeric
        [/"tinyint"/ig,                         '"number(3)"'],
        [/"smallint"/ig,                        '"number(5)"'],
        [/"integer"/ig,                         '"number(10)"'],
        [/"bigint"/ig,                          '"number(19)"'],
        [/"decimal\(([0-9]+),\s*([0-9]+)\)"/ig, '"number($1,$2)"'],
        [/"decimal\(([0-9]+)\)"/ig,             '"number($1)"'],                
        [/"numeric\(([0-9]+),\s*([0-9]+)\)"/ig, '"number($1,$2)"'],
        [/"numeric\(([0-9]+)\)"/ig,             '"number($1)"'],
        [/"float"/ig,                           '"binary_float"'],
        [/"double"/ig,                          '"binary_double"'],
    // Boolean
        [/"boolean"/ig,                         '"number(1)"'],
    // Monetairy 
        [/"money"/ig,                           '"number(19,4)"'],
    // Date/Time
        [/"time\(([0-9]+)\)"/ig,                '"timestamp($1)"'],
        [/"time"/ig,                            '"timestamp"'],     
        [/"timetz\(([0-9]+)\)"/ig,              '"timestamp($1) with time zone"'],
        [/"timetz"/ig,                          '"timestamp with time zone"'],
        [/"datetime"/ig,                        '"date"'],        
        [/"timestamp\(([0-9]+)\)"/ig,           '"timestamp($1)"'],    
        [/"timestamp"/ig,                       '"timestamp"'],
        [/"timestamptz\(([0-9]+)\)"/ig,         '"timestamp($1) with time zone"'],
        [/"timestamptz"/ig,                     '"timestamp with time zone"'],
    // Character
        //char	                                Fixed length with maximum length of 8000 characters        
        [/"varchar\(([0-9]+)\)"/ig,             '"varchar2($1)"'],
        [/"longvarchar"/ig,                     '"clob"'],  
        //clob                                  4GB
        //nchar	                                Fixed length with maximum length of 4000 characters                        
        [/"nvarchar\(([0-9]+)\)"/ig,            '"nvarchar2($1)"'],
        [/"nlongvarchar"/ig,                    '"nclob"'], 
        //nclob                                 4GB        
    // Binary
        [/"binary\(([0-9]+)\)"/ig,              '"raw($1)"'],
        [/"varbinary\(([0-9]+)\)"/ig,           '"blob"'],
        [/"longvarbinary"/ig,                   '"blob"'],
        //blob	                                4GB binary data
    // Miscellaneous
        [/"xml"/ig,                             '"xmltype"'],    
        [/"json"/ig,                            '"clob"'], // add CHECK (jsonColumn IS JSON)!
        //[/"array"/ig,                           '"blob"'], // create type with nested table?    
        [/"guid"/ig,                            '"raw(16)"']
    ],
    Oracle_to_Generic: [
    // Numeric      
        [/"number\((1|2)(,0)?\)"/ig,            '"tinyint"'],	  
        [/"number\(([3-5])(,0)?\)"/ig,          '"smallint"'],
        [/"number\(([6-9])(,0)?\)"/ig,          '"integer"'],       	              
        [/"number\((1[0-9])(,0)?\)"/ig,         '"bigint"'],
        [/"number\(([0-9]+),\s*([0-9]+)\)"/ig,  '"decimal($1,$2)"'],          
        [/"number\(([0-9]+)\)"/ig,              '"decimal($1)"'],
        [/"number(\(\*\))?"/ig,                 '"double"'],    
        [/"binary_float"/ig,                    '"float"'],
        [/"binary_double"/ig,                   '"double"'],
        [/"float\(([0-9]+)\)"/ig,               '"double"'],        
    // Boolean
    // Monetary     
    // Date/Time
        [/"date"|"DATE"/g,                      '"datetime"'], // Attributes named Date are not to be converted.  
        [/"timestamp\(([0-9])\)\s+with\s+time\s+zone"/ig, '"timestamptz($1)"'],    
        [/"timestamp\s+with\s+time\s+zone"/ig,  '"timestamptz"'],             
    // Character
        [/"char\(([0-9]+)\s*(byte|char)?\s*\)"/ig, '"char($1)"'],
        [/"varchar2\(([0-9]+)\s*(byte|char)?\s*\)"/ig, '"varchar($1)"'],
        [/"nvarchar2\(([0-9]+)\)"/ig,           '"nvarchar($1)"'],
        [/"long"/ig,                            '"longvarchar"'],
    // Binary
        [/"raw\(([0-9]+)\)"/ig,                 '"binary($1)"'],    
        [/"long raw"/ig,                        '"longvarbinary"'],  
        [/"bfile"/ig,                           '"blob"'],                 
    // Miscellaneous
        [/"xmltype"/ig,                         '"xml"'],    
        [/"uritype"/ig,                         '"clob"'], 
        [/"rowid"/ig,                           '"binary(16)"'], 
        [/"urowid(\([0-9]+\))?"/ig,             '"longvarbinary"'], 
        [/"guid"/ig,                            '"raw(16)"']
    ],
    Generic_to_PostgreSQL: [
    // Numeric 
        [/"tinyint"/ig,                         '"smallint"'], // [^"]*?" skip all until " , needed when arrays are possible.
        //smallint                              -32,768	                    32,767
        //integer	                            -2,147,483,648              2,147,483,647
        //bigint	                            -9,223,372,036,854,775,808  9,223,372,036,854,775,807
        //decimal	                            -10^38 +1	                10^38 -1
        //numeric	                            -10^38 +1	                10^38 -1          
        [/"float"/ig,                           '"real"'],
        [/"double"/ig,                          '"double precision"'],
    // Boolean
        //boolean                               true, yes, on, 1            false, no, off, 0
    // Monetary
        //money 
    // Date/Time
        //date	                                Stores date in the format YYYY-MM-DD
        //time	                                Stores time in the format HH:MI:SS
        //timetz                                Stores time in the format HH:MI:SS, with time zone
        [/"datetime"/ig,                        '"timestamp"'],
        [/"timestamp\(([7-9]+)\)"/ig,           '"timestamp"'],
        [/"timestamptz\(([7-9]+)\)"/ig,         '"timestamptz"'],     
        //timestamp	                            Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss
        //timestamptz                           Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss, with time zone  
    // Character 
        //char	                                Fixed length with maximum length of 8000 characters
        //varchar	                            Variable length storage with maximum length of 8000 characters
        [/"longvarchar"/ig,                     '"text"'],
        [/"clob"/ig,                            '"text"'],                   
        [/"nchar\(([0-9]+)\)"/ig,               '"char($1)"'], 
        [/"nvarchar\(([0-9]+)\)"/ig,            '"varchar($1)"'],         
        [/"nlongvarchar"/ig,                    '"text"'],
        [/"nclob"/ig,                           '"text"'],
    // Binary 
        [/"binary\(([0-9]+)\)"/ig,              '"bytea"'],
        [/"varbinary\(([0-9]+)\)"/ig,           '"bytea"'],                                                 
        [/"longvarbinary"/ig,                   '"bytea"'], 
        [/"blob"/ig,                            '"bytea"'], 
    // Miscellaneous 
        //xml	                                for storing xml data 
        [/"json"/ig,                            '"jsonb"'], // jsonb is faster than json in retreval
        //array                                 (offered in SQL99) is fixed-length and ordered collection of elements
        [/"guid"/ig,                            '"uuid"']             
      ],
    PostgreSQL_to_Generic: [
    // Numeric
        [/"smallserial"|"serial2"|"int2"/ig,    '"smallint"'], // smallserial - smallint identity(1,1)
        [/"serial"|"serial4"|"int"|"int4"/ig,   '"integer"'], // serial - integer identity(1,1)
        [/"bigserial"|"serial8"|"int8"/ig,      '"bigint"'], // bigserial - bigint identity(1,1)
        [/"real"|"float4"/ig,                   '"float"'],
        [/"double precision"|"float8"/ig,       '"double"'],
    // Boolean
    // Monetary     
    // Date/Time
        [/"time\(([0-9])\)\s+without\s+time\s+zone"/ig, '"time($1)"'],    
        [/"time\s+without\s+time\s+zone"/ig,    '"time"'],
        [/"time\(([0-9])\)\s+with\s+time\s+zone"/ig, '"timetz($1)"'],    
        [/"time\s+with\s+time\s+zone"/ig,       '"timetz"'],           
        [/"timestamp\(([0-9])\)\s+without\s+time\s+zone"/ig, '"timestamp($1)"'],    
        [/"timestamp\s+without\s+time\s+zone"/ig,  '"timestamp"'], 
        [/"timestamp\(([0-9])\)\s+with\s+time\s+zone"/ig, '"timestamptz($1)"'],    
        [/"timestamp\s+with\s+time\s+zone"/ig,  '"timestamptz"'],    
    // Character
        [/"character\s+varying\(([0-9]+)\)"/ig, '"nvarchar($1)"'],
        [/"varchar\(([0-9]+)\)"/ig,             '"nvarchar($1)"'],
        [/"text"/ig,                            '"nlongvarchar"'],                
        [/"character\(([0-9]+)\)"/ig,           '"nchar($1)"'],
        [/"char\(([0-9]+)\)"/ig,                '"nchar($1)"'],
    // Binary 
        [/"bytea"/ig,                           '"longvarbinary"'],
    // Miscellaneous
        [/"uuid"/ig,                            '"guid"'],
        [/"jsonb"/ig,                           '"json"']
    ],
    Generic_to_Vertica: [
    // Numeric      
        //tinyint	                            0	                        255
        //smallint                              -32,768	                    32,767
        //integer	                            -2,147,483,648              2,147,483,647
        //bigint	                            -9,223,372,036,854,775,808  9,223,372,036,854,775,807
        //decimal	                            -10^38 +1	                10^38 -1
        //numeric	                            -10^38 +1	                10^38 -1
        //float	                                -3.40E + 38	                3.40E + 38
        [/"double"/ig,                          '"double precision"'],
    // Boolean
        //boolean                               true, yes, on, 1            false, no, off, 0
    // Monetary
        [/"money"/ig,                           '"money(18,4)"'],           
    // Date/Time
        //date	                                Stores date in the format YYYY-MM-DD
        //time	                                Stores time in the format HH:MI:SS
        //timetz                                Stores time in the format HH:MI:SS, with time zone
        //datetime	                            Stores date and time information in the format YYYY-MM-DD HH:MI:SS
        //timestamp	                            Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss
        //timestamptz                           Stores date and time information in the format YYYY-MM-DD HH:MI:SS.ssssssssss, with time zone
    // Character
        //char	                                Fixed length with maximum length of 8000 characters
        //varchar	                            Variable length storage with maximum length of 8000 characters
        [/"longvarchar"/ig,                     '"long varchar(32000000)"'], // 32 MB max
        [/"clob"/ig,                            '"long varchar(32000000)"'],
        [/"nchar\(([0-9]+)\)"/ig,               '"char($1)"'], // should be $1*3
        [/"nvarchar\(([0-9]+)\)"/ig,            '"varchar($1)"'],         
        [/"nlongvarchar"/ig,                    '"long varchar(32000000)"'],
        [/"nclob"/ig,                           '"long varchar(32000000)"'],
    // Binary
        //binary	                            Fixed length with maximum length of 8,000 bytes
        //varbinary   	                        Variable length storage with maximum length of 8,000 bytes
        [/"longvarbinary"/ig,	                '"long varbinary(32000000)"'],
        [/"blob"/ig,                            '"long varbinary(32000000)"'],
    // Miscellaneous
        [/"xml"/ig,	                            '"long varchar(32000000)"'],
        [/"json"/ig,	                        '"long varchar(32000000)"'], // Json can be loaded in a flex table!
        [/"guid"/ig,                            '"uuid"']       
    ],
    Vertica_to_Generic:[
    // Numeric 
        [/"tinyint"/ig,                         '"bigint"'],
        [/"smallint"/ig,                        '"bigint"'],
        [/"int"/ig,                             '"bigint"'],
        [/"integer"/ig,                         '"bigint"'],  
        [/"int8"/ig,                            '"bigint"'],  
        [/"decimal"/ig,                         '"decimal(37,15)"'],         
        [/"numeric"/ig,                         '"numeric(37,15)"'], 
        [/"number\(([0-9]+),\s*([0-9]+)\)"/ig,  '"decimal($1,$2)"'],          
        [/"number\(([0-9]+)\)"/ig,              '"decimal($1)"'],
        [/"number"/ig,                          '"decimal(38,0)"'],  
        [/"double precision"/ig,                '"double"'],   
        [/"float\(([0-9]+)\)"/ig,               '"double"'],
        [/"float"|"float8"/ig,                  '"double"'],          
        [/"real"/ig,                            '"double"'],  
    // Boolean      
    // Monetary    
        [/"money\(([0-9]+),\s*([0-4]+)\)"/ig,   '"money"'],          
        [/"money\(([0-9]+)\)"/ig,               '"money"'],
    // Date/Time 
        [/"time\(([0-9])\)\s+without\s+time\s*zone"/ig, '"time($1)"'],    
        [/"time\s+without\s+time\s*zone"/ig,    '"time"'],
        [/"time\(([0-9])\)\s+with\s+time\s*zone"/ig, '"timetz($1)"'],    
        [/"time\s+with\s+time\s*zone"/ig,       '"timetz"'],
        [/"smalldatetime"/ig,                   '"timestamp"'],
        [/"datetime"/ig,                        '"timestamp"'], 
        [/"timestamp\(([0-9])\)\s+without\s+time\s*zone"/ig, '"timestamp($1)"'],    
        [/"timestamp\s+without\s+time\s*zone"/ig,  '"timestamp"'], 
        [/"timestamp\(([0-9])\)\s+with\s+time\s*zone"/ig, '"timestamptz($1)"'],    
        [/"timestamp\s+with\s+time\s*zone"/ig,  '"timestamptz"'],
    // Character
        [/"varchar\(([8-9][0-9][0-9][1-9]|9000|[1-9][0-9]{4,})\)"/ig, '"longvarchar"'], // varchar > 8000
        [/"varchar"/ig,                          '"varchar(80)"'], //        
        [/"character\s+varying\(([8-9][0-9][0-9][1-9]|9000|[1-9][0-9]{4,})\)"/ig,   '"longvarchar"'], // varchar > 8000
        [/"character\s+varying"/ig,              '"varchar(80)"'],       
        [/"char(acter)?\(([8-9][0-9][0-9][1-9]|9000|[1-9][0-9]{4,})\)"/ig, '"longvarchar"'], // char > 8000
        [/"char(acter)?"/ig,                     '"char(1)"'], // 
        [/"long\s+varchar\(([0-9]+)\)"/ig,       '"longvarchar"'],
    // Binary
        [/"long\s+varbinary\(([0-9]+)\)"/ig,     '"longvarbinary"'],
    // Miscellaneous 
        [/"uuid"/ig,                             '"guid"']                            
    ],
    // Snowflake has one NUMBER type, and INT, BIGINT and the like are names for NUMBER(38,0), but the names
    // say what the model meant, so they are kept. FLOAT, DOUBLE and REAL are all a 64 bit float. A text type
    // holds Unicode and has no separate national variant. There is no time with a zone, no XML type, no uuid.
    Snowflake_to_Generic: [
    // Numeric
        [/"byteint"/ig,                         '"tinyint"'],
        [/"int"/ig,                             '"integer"'],
        [/"number\((1|2)(,\s*0)?\)"/ig,         '"tinyint"'],
        [/"number\(([3-5])(,\s*0)?\)"/ig,       '"smallint"'],
        [/"number\(([6-9])(,\s*0)?\)"/ig,       '"integer"'],
        [/"number\((1[0-9])(,\s*0)?\)"/ig,      '"bigint"'],
        [/"number\(([0-9]+),\s*([0-9]+)\)"/ig,  '"decimal($1,$2)"'],
        [/"number\(([0-9]+)\)"/ig,              '"decimal($1)"'],
        [/"number"/ig,                          '"decimal(38,0)"'],
        [/"(float4|float8|float|real|double precision)"/ig, '"double"'],
    // Date/Time
        [/"datetime"/ig,                        '"timestamp"'],
        [/"timestamp_ntz\(([0-9])\)"/ig,        '"timestamp($1)"'],
        [/"timestamp_ntz"/ig,                   '"timestamp"'],
        [/"timestamp_(tz|ltz)\(([0-9])\)"/ig,   '"timestamptz($2)"'],
        [/"timestamp_(tz|ltz)"/ig,              '"timestamptz"'],
    // Character
        [/"(varchar|string|text|nvarchar|char\s+varying|character\s+varying|nchar|char|character)\(((?:400[1-9]|40[1-9][0-9]|4[1-9][0-9]{2}|[5-9][0-9]{3}|[1-9][0-9]{4,}))\)"/ig, '"nlongvarchar"'], // longer than 4000
        [/"(varchar|string|text|nvarchar|char\s+varying|character\s+varying)\(([0-9]+)\)"/ig, '"nvarchar($2)"'],
        [/"(nchar|char|character)\(([0-9]+)\)"/ig, '"nchar($2)"'],
        [/"(varchar|string|text|nvarchar|char\s+varying|character\s+varying)"/ig, '"nlongvarchar"'],
        [/"(nchar|char|character)"/ig,          '"nchar(1)"'],
    // Binary
        [/"(binary|varbinary)"/ig,              '"longvarbinary"'],
    // Miscellaneous
        [/"(variant|object|array)"/ig,          '"json"'],
    // default timestamp
        [/"sysdate\(\)"|"current_timestamp\(\)"/ig, '"current_timestamp"']
    ],
    Generic_to_Snowflake: [
    // Numeric
        [/"(decimal|numeric)\(([0-9]+),\s*([0-9]+)\)"/ig, '"number($2,$3)"'],
        [/"(decimal|numeric)\(([0-9]+)\)"/ig,   '"number($2)"'],
        [/"(decimal|numeric)"/ig,               '"number"'],
    // Monetary
        [/"money"/ig,                           '"number(19,4)"'],
    // Date/Time
        [/"timetz\(([0-9]+)\)"/ig,              '"time($1)"'],
        [/"timetz"/ig,                          '"time"'],
        [/"timestamp\(([0-9]+)\)"/ig,           '"timestamp_ntz($1)"'],
        [/"timestamp"/ig,                       '"timestamp_ntz"'],
        [/"timestamptz\(([0-9]+)\)"/ig,         '"timestamp_tz($1)"'],
        [/"timestamptz"/ig,                     '"timestamp_tz"'],
    // Character
        [/"nchar\(([0-9]+)\)"/ig,               '"char($1)"'],
        [/"nvarchar\(([0-9]+)\)"/ig,            '"varchar($1)"'],
        [/"(longvarchar|clob|nlongvarchar|nclob)"/ig, '"varchar"'],
    // Binary
        [/"(longvarbinary|blob)"/ig,            '"binary"'],
    // Miscellaneous
        [/"xml"/ig,                             '"varchar"'],
        [/"json"/ig,                            '"variant"'],
        [/"guid"/ig,                            '"varchar(36)"'],
    // default timestamp: UTC, which is what a timestamp_ntz holds
        [/"current_timestamp"/ig,               '"sysdate()"']
    ],
    // BigQuery has INT64 (INT, SMALLINT, INTEGER, BIGINT, TINYINT and BYTEINT are names for it), NUMERIC (precision
    // 38, scale 9 at most) and BIGNUMERIC, FLOAT64, BOOL, STRING(n), BYTES(n), and DATETIME (a calendar time with no
    // zone, microseconds) against TIMESTAMP (an instant). It has no money, no time with a zone, no xml, no uuid.
    BigQuery_to_Generic: [
    // Numeric
        [/"int64"/ig,                           '"bigint"'],
        [/"int"/ig,                             '"integer"'],
        [/"byteint"/ig,                         '"tinyint"'],
        [/"bignumeric\(([0-9]|[12][0-9]|3[0-8]),\s*([0-9]+)\)"/ig, '"decimal($1,$2)"'],
        [/"bignumeric(\([0-9]+(,\s*[0-9]+)?\))?"/ig, '"decimal(38,18)"'],
        [/"numeric\(([0-9]+),\s*([0-9]+)\)"/ig, '"decimal($1,$2)"'],
        [/"numeric\(([0-9]+)\)"/ig,             '"decimal($1)"'],
        [/"numeric"/ig,                         '"decimal(38,9)"'],
        [/"float64"/ig,                         '"double"'],
    // Boolean
        [/"bool"/ig,                            '"boolean"'],
    // Date/Time
        [/"datetime"/ig,                        '"timestamp(6)"'],
        [/"timestamp"/ig,                       '"timestamptz(6)"'],
    // Character
        [/"string\(((?:400[1-9]|40[1-9][0-9]|4[1-9][0-9]{2}|[5-9][0-9]{3}|[1-9][0-9]{4,}))\)"/ig, '"nlongvarchar"'], // longer than 4000
        [/"string\(([0-9]+)\)"/ig,              '"nvarchar($1)"'],
        [/"string"/ig,                          '"nlongvarchar"'],
    // Binary
        [/"bytes\(((?:800[1-9]|80[1-9][0-9]|8[1-9][0-9]{2}|9[0-9]{3}|[1-9][0-9]{4,}))\)"/ig, '"longvarbinary"'], // longer than 8000
        [/"bytes\(([0-9]+)\)"/ig,               '"varbinary($1)"'],
        [/"bytes"/ig,                           '"longvarbinary"'],
    // default timestamp
        [/"current_datetime\(\)"|"current_timestamp\(\)"/ig, '"current_timestamp"']
    ],
    Generic_to_BigQuery: [
    // Numeric
        [/"(tinyint|smallint|integer|bigint)"/ig, '"int64"'],
        [/"(decimal|numeric)\(([0-9]|[12][0-9]|3[0-8]),\s*([0-9])\)"/ig, '"numeric($2,$3)"'],
        [/"(decimal|numeric)\(([0-9]+),\s*([0-9]+)\)"/ig, '"bignumeric($2,$3)"'],
        [/"(decimal|numeric)\(([0-9]+)\)"/ig,   '"numeric($2)"'],
        [/"(decimal|numeric)"/ig,               '"numeric"'],
        [/"(float|double)"/ig,                  '"float64"'],
    // Boolean
        [/"boolean"/ig,                         '"bool"'],
    // Monetary
        [/"money"/ig,                           '"numeric(19,4)"'],
    // Date/Time
        [/"time\(([0-9]+)\)"/ig,                '"time"'],
        [/"timetz(\([0-9]+\))?"/ig,             '"time"'],
        [/"timestamp(\([0-9]+\))?"/ig,          '"datetime"'],
        [/"timestamptz(\([0-9]+\))?"/ig,        '"timestamp"'],
    // Character
        [/"(char|varchar|nchar|nvarchar)\(([0-9]+)\)"/ig, '"string($2)"'],
        [/"(longvarchar|clob|nlongvarchar|nclob)"/ig, '"string"'],
    // Binary
        [/"(binary|varbinary)\(([0-9]+)\)"/ig,  '"bytes($2)"'],
        [/"(longvarbinary|blob)"/ig,            '"bytes"'],
    // Miscellaneous
        [/"xml"/ig,                             '"string"'],
        [/"guid"/ig,                            '"string(36)"'],
    // default timestamp: the DATETIME that the changing time is held in
        [/"current_timestamp"/ig,               '"current_datetime()"']
    ],
    // StarRocks counts the length of a CHAR or a VARCHAR in bytes of UTF-8, up to 4 a character, and a CHAR holds at most
    // 255 bytes, a VARCHAR 1,048,576 (STRING is a VARCHAR(65533)). Its TINYINT has a sign (-128 to 127). DATETIME holds
    // microseconds (from 3.3.5) and has no time zone. There is no TIME type, no type with a time zone, no money, no xml
    // and no uuid. LARGEINT is a 128 bit integer.
    StarRocks_to_Generic: [
    // Numeric
        [/"int"/ig,                             '"integer"'],
        [/"largeint"/ig,                        '"decimal(38,0)"'],
    // Date/Time
        [/"datetime"/ig,                        '"timestamp(6)"'],
    // Character
        [/"string"/ig,                          '"nlongvarchar"'],
        [/"varchar\(((?:400[1-9]|40[1-9][0-9]|4[1-9][0-9]{2}|[5-9][0-9]{3}|[1-9][0-9]{4,}))\)"/ig, '"nlongvarchar"'], // longer than 4000
        [/"varchar\(([0-9]+)\)"/ig,             '"nvarchar($1)"'],
        [/"varchar"/ig,                         '"nvarchar(1)"'],
        [/"char\(([0-9]+)\)"/ig,                '"nchar($1)"'],
        [/"char"/ig,                            '"nchar(1)"'],
    // Binary
        [/"(varbinary|binary)\(((?:800[1-9]|80[1-9][0-9]|8[1-9][0-9]{2}|9[0-9]{3}|[1-9][0-9]{4,}))\)"/ig, '"longvarbinary"'], // longer than 8000
        [/"(varbinary|binary)\(([0-9]+)\)"/ig,  '"varbinary($2)"'],
        [/"(varbinary|binary)"/ig,              '"longvarbinary"'],
    // default timestamp
        [/"utc_timestamp\(\)"|"now\(\)"|"current_timestamp\(\)"/ig, '"current_timestamp"']
    ],
    Generic_to_StarRocks: [
    // Numeric
        [/"tinyint"/ig,                         '"smallint"'], // 0 to 255 does not fit a TINYINT with a sign
        [/"integer"/ig,                         '"int"'],
        // a whole number is an integer type, since a key (an identity, say) cannot be a DECIMAL
        [/"(decimal|numeric)\(([1-9]|1[0-8])(,\s*0)?\)"/ig, '"bigint"'],
        [/"(decimal|numeric)\((19|2[0-9]|3[0-8])(,\s*0)?\)"/ig, '"largeint"'],
        [/"numeric\(([0-9]+),\s*([0-9]+)\)"/ig, '"decimal($1,$2)"'],
        [/"numeric\(([0-9]+)\)"/ig,             '"decimal($1)"'],
        [/"numeric"/ig,                         '"decimal"'],
    // Monetary
        [/"money"/ig,                           '"decimal(19,4)"'],
    // Date/Time
        [/"(time|timetz)(\([0-9]+\))?"/ig,      '"varchar(21)"'], // hh:mm:ss.ffffff, and a zone +hh:mm
        [/"(timestamp|timestamptz)(\([0-9]+\))?"/ig, '"datetime"'],
    // Character: a national character takes up to 4 bytes
        [/"(nchar|nvarchar)\(([0-9]+)\)"/ig,    function(type, name, length) { return '"varchar(' + Math.min(4 * length, 1048576) + ')"'; }],
        [/"char\(([0-9]+)\)"/ig,                function(type, length) { return 1 * length <= 255 ? type : '"varchar(' + length + ')"'; }],
        [/"(longvarchar|clob|nlongvarchar|nclob)"/ig, '"varchar(1048576)"'],
    // Binary
        [/"binary\(([0-9]+)\)"/ig,              '"varbinary($1)"'],
        [/"(longvarbinary|blob)"/ig,            '"varbinary(1048576)"'],
    // Miscellaneous: a geography or a geometry is kept as its text (WKT), which the spatial functions read
        [/"xml"/ig,                             '"varchar(1048576)"'],
        [/"guid"/ig,                            '"varchar(36)"'],
        [/"(geography|geometry)"/ig,            '"varchar(1048576)"'],
    // default timestamp: UTC, which is what a DATETIME changing time holds
        [/"current_timestamp"/ig,               '"utc_timestamp()"']
    ],
    // The attributes of a model that hold a data type, or a default expression that depends on the database (now) or
    // the default schema (capsule). Nothing else is converted: an attribute is not touched because it is called Text.
    ATTRIBUTES: ['dataRange', 'timeRange', 'identity', 'changingRange', 'metadataType', 'positIdentity', 'positingRange',
        'positorRange', 'reliabilityRange', 'equivalentRange', 'chronon', 'now', 'encapsulation', 'capsule'],
    // the databases that can be converted from and to, each through the generic types
    databases: function() {
        var names = ['Generic'];
        for(var key in this) {
            var match = /^(.+)_to_Generic$/.exec(key);
            if(match && this['Generic_to_' + match[1]])
                names.push(match[1]);
        }
        return names;
    },
    // the rules that take a value from one database to another, or undefined if there is no such database
    rulesFor: function(source, target) {
        var toGeneric = source == 'Generic' ? [] : this[source + '_to_Generic'];
        var fromGeneric = target == 'Generic' ? [] : this['Generic_to_' + target];
        if(!toGeneric || !fromGeneric)
            return undefined;
        return { toGeneric: toGeneric, fromGeneric: fromGeneric };
    },
    // one value, with the rules of a list: the first one that matches decides, as a value has one type
    // (rules are written for a quoted value, which is how a type is told from a part of a longer text)
    applyFirst: function(quoted, rules) {
        var rule;
        for(var i = 0; rule = rules[i]; i++) {
            if(quoted.search(rule[this.MATCH]) >= 0)
                return quoted.replace(rule[this.MATCH], rule[this.REPLACE]);
        }
        return quoted;
    },
    convertValue: function(value, rules) {
        var quoted = this.applyFirst('"' + value + '"', rules.toGeneric);
        quoted = this.applyFirst(quoted, rules.fromGeneric);
        return quoted.substring(1, quoted.length - 1);
    },
    // the text of a model, with the data types of the attributes in ATTRIBUTES converted; throws if a database is unknown
    convertText: function(text, source, target) {
        var rules = this.rulesFor(source, target);
        if(!rules) {
            var known = this.databases().join(', ');
            if(!this.rulesFor(source, 'Generic'))
                throw new Error('Conversion from ' + source + ' is not supported (known: ' + known + ').');
            throw new Error('Conversion to ' + target + ' is not supported (known: ' + known + ').');
        }
        if(source == target)
            return text;
        var self = this;
        var pattern = new RegExp('(\\s(?:' + this.ATTRIBUTES.join('|') + ')=)"([^"]*)"', 'g');
        return text.replace(pattern, function(whole, name, value) {
            return name + '"' + self.convertValue(value, rules) + '"';
        });
    },
    convert: function(xml, source, target) {
        var str;
        try {
            str = this.convertText((new XMLSerializer()).serializeToString(xml), source, target);
        } catch(e) {
            alert(e.message);
            return xml;
        }
        return (new DOMParser()).parseFromString(str, 'text/xml');
    }
};
